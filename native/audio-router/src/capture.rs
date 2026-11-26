//! Process-loopback approach informed by Briks v1.6.5 process_audio.rs (AGPL-3.0).
//! Private stdio transport, fail-closed routing and bounded, joined workers.
use crate::policy::{selected_roots, selected_window_roots, ProcessInfo};
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, VecDeque},
    io::{self, BufRead, Write},
    sync::{
        atomic::{AtomicBool, Ordering},
        mpsc, Arc, Mutex,
    },
    thread,
    time::{Duration, Instant},
};
use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};
use wasapi::{
    AudioClient, DeviceEnumerator, Direction, SampleType, SessionState, StreamMode, WaveFormat,
};
const RATE: usize = 48_000;
const CHANNELS: usize = 2;
const FRAMES: usize = 480;
const MAX_SAMPLES: usize = RATE / 5 * CHANNELS;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Route {
    pub mode: String,
    #[serde(default)]
    pub apps: Vec<String>,
    pub owner_pid: u32,
    #[serde(default)]
    pub window_handle: Option<String>,
}

#[link(name = "user32")]
extern "system" {
    fn GetWindowThreadProcessId(hwnd: *mut std::ffi::c_void, pid: *mut u32) -> u32;
}

fn window_process(handle: &str) -> Result<u32, String> {
    let value=handle.parse::<usize>().ok().filter(|v|*v!=0)
        .ok_or_else(||"Identificação de janela inválida.".to_string())?;
    let mut pid=0;
    // The HWND comes from Electron's selected desktop source, not renderer input.
    let thread=unsafe { GetWindowThreadProcessId(value as *mut std::ffi::c_void, &mut pid) };
    if thread==0 || pid==0 { return Err("A janela selecionada não está mais disponível.".into()); }
    Ok(pid)
}
#[derive(Serialize)]
pub struct App {
    pub name: String,
    pub label: String,
    pub playing: bool,
}

fn process_table(system: &mut System) -> Vec<ProcessInfo> {
    system.refresh_processes_specifics(
        ProcessesToUpdate::All,
        true,
        ProcessRefreshKind::nothing().with_exe(UpdateKind::OnlyIfNotSet),
    );
    system
        .processes()
        .iter()
        .map(|(pid, process)| ProcessInfo {
            pid: pid.as_u32(),
            parent: process.parent().map(|id| id.as_u32()),
            name: process.name().to_string_lossy().to_lowercase(),
        })
        .collect()
}
fn sessions() -> Result<Vec<(u32, bool)>, String> {
    let enumerator = DeviceEnumerator::new().map_err(|e| e.to_string())?;
    let devices = enumerator
        .get_device_collection(&Direction::Render)
        .map_err(|e| e.to_string())?;
    let mut result = Vec::new();
    for device in &devices {
        let Ok(device) = device else { continue };
        let Ok(manager) = device.get_iaudiosessionmanager() else {
            continue;
        };
        let Ok(list) = manager.get_audiosessionenumerator() else {
            continue;
        };
        for index in 0..list.get_count().unwrap_or(0) {
            let Ok(control) = list.get_session(index) else {
                continue;
            };
            let state = control.get_state().unwrap_or(SessionState::Expired);
            if state == SessionState::Expired {
                continue;
            }
            if let Ok(pid) = control.get_process_id() {
                if pid != 0 {
                    result.push((pid, state == SessionState::Active));
                }
            }
        }
    }
    Ok(result)
}
pub fn list_apps(owner_pid: u32) -> Result<Vec<App>, String> {
    let mut system = System::new().map_err(|e| e.to_string())?;
    let processes = process_table(&mut system);
    let mut grouped: BTreeMap<String, bool> = BTreeMap::new();
    for (pid, playing) in sessions()? {
        if !selected_roots(&processes, &[pid], "all", &[], owner_pid).contains(&pid) {
            continue;
        }
        let Some(process) = system.process(Pid::from_u32(pid)) else {
            continue;
        };
        let name = process.name().to_string_lossy().to_lowercase();
        grouped
            .entry(name)
            .and_modify(|value| *value |= playing)
            .or_insert(playing);
    }
    let mut apps: Vec<_> = grouped
        .into_iter()
        .map(|(name, playing)| {
            let stem = name.strip_suffix(".exe").unwrap_or(&name);
            let mut chars = stem.chars();
            let label = chars
                .next()
                .map(|first| first.to_uppercase().collect::<String>() + chars.as_str())
                .unwrap_or_default();
            App {
                name,
                label,
                playing,
            }
        })
        .collect();
    apps.sort_by(|a, b| b.playing.cmp(&a.playing).then(a.name.cmp(&b.name)));
    Ok(apps)
}
pub fn ancestor_names(pid: u32) -> Result<Vec<String>, String> {
    let mut system = System::new().map_err(|e| e.to_string())?;
    let table = process_table(&mut system);
    let mut current = Some(pid);
    let mut seen = Vec::new();
    let mut names = Vec::new();
    while let Some(id) = current {
        if seen.len() >= 64 || seen.contains(&id) {
            break;
        }
        seen.push(id);
        let Some(process) = table.iter().find(|item| item.pid == id) else {
            break;
        };
        names.push(process.name.clone());
        current = process.parent;
    }
    Ok(names)
}
fn open_process(
    pid: u32,
) -> Result<(AudioClient, wasapi::Handle, wasapi::AudioCaptureClient), String> {
    let format = WaveFormat::new(32, 32, &SampleType::Float, RATE, CHANNELS, None);
    let mut client =
        AudioClient::new_application_loopback_client(pid, true).map_err(|e| e.to_string())?;
    client
        .initialize_client(
            &format,
            &Direction::Capture,
            &StreamMode::EventsShared {
                autoconvert: true,
                buffer_duration_hns: 0,
            },
        )
        .map_err(|e| e.to_string())?;
    let event = client.set_get_eventhandle().map_err(|e| e.to_string())?;
    let capture = client.get_audiocaptureclient().map_err(|e| e.to_string())?;
    client.start_stream().map_err(|e| e.to_string())?;
    Ok((client, event, capture))
}
pub fn probe() -> Result<(), String> {
    let (client, _event, _capture) = open_process(std::process::id())?;
    client.stop_stream().map_err(|e| e.to_string())
}
struct Source {
    pid: u32,
    samples: Arc<Mutex<VecDeque<f32>>>,
    stop: Arc<AtomicBool>,
    thread: Option<thread::JoinHandle<()>>,
}
impl Drop for Source {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
        if let Some(thread) = self.thread.take() {
            let _ = thread.join();
        }
    }
}
impl Source {
    fn start(
        pid: u32,
        global: Arc<AtomicBool>,
        errors: mpsc::Sender<(u32, String)>,
    ) -> Result<Self, String> {
        let samples = Arc::new(Mutex::new(VecDeque::new()));
        let stop = Arc::new(AtomicBool::new(false));
        let (ready_tx, ready_rx) = mpsc::channel();
        let queue = samples.clone();
        let stopped = stop.clone();
        let handle = thread::Builder::new()
            .name(format!("vila-app-{pid}"))
            .spawn(move || {
                if let Err(error) = wasapi::initialize_mta().ok() {
                    let _ = ready_tx.send(Err(error.to_string()));
                    return;
                }
                {
                    match open_process(pid) {
                        Err(error) => {
                            let _ = ready_tx.send(Err(error));
                        }
                        Ok((client, event, capture)) => {
                            let _ = ready_tx.send(Ok(()));
                            let mut raw = VecDeque::new();
                            let result = (|| -> Result<(), String> {
                                while !global.load(Ordering::Relaxed)
                                    && !stopped.load(Ordering::Relaxed)
                                {
                                    while capture
                                        .get_next_packet_size()
                                        .map_err(|e| e.to_string())?
                                        .unwrap_or(0)
                                        != 0
                                    {
                                        capture
                                            .read_from_device_to_deque(&mut raw)
                                            .map_err(|e| e.to_string())?;
                                    }
                                    {
                                        let mut buffer = queue.lock().map_err(|_| {
                                            "Buffer de áudio indisponível".to_string()
                                        })?;
                                        while raw.len() >= 4 {
                                            let bytes = [
                                                raw.pop_front().unwrap(),
                                                raw.pop_front().unwrap(),
                                                raw.pop_front().unwrap(),
                                                raw.pop_front().unwrap(),
                                            ];
                                            let value = f32::from_le_bytes(bytes);
                                            buffer.push_back(if value.is_finite() {
                                                value
                                            } else {
                                                0.0
                                            });
                                        }
                                        while buffer.len() > MAX_SAMPLES {
                                            buffer.pop_front();
                                        }
                                    }
                                    let _ = event.wait_for_event(30);
                                }
                                Ok(())
                            })();
                            let _ = client.stop_stream();
                            if let Err(error) = result {
                                let _ = errors.send((pid, error));
                            }
                        }
                    }
                }
                wasapi::deinitialize();
            })
            .map_err(|e| e.to_string())?;
        let source = Self {
            pid,
            samples,
            stop,
            thread: Some(handle),
        };
        match ready_rx.recv_timeout(Duration::from_secs(3)) {
            Ok(Ok(())) => Ok(source),
            Ok(Err(error)) => Err(format!("Falha ao capturar aplicativo ({pid}): {error}")),
            Err(_) => Err("O aplicativo não respondeu à captura de áudio.".into()),
        }
    }
}
pub fn stream() -> Result<(), String> {
    let input = io::stdin();
    let mut input = input.lock();
    let mut line = String::new();
    input.read_line(&mut line).map_err(|e| e.to_string())?;
    let route: Route =
        serde_json::from_str(&line).map_err(|e| format!("Seleção de áudio inválida: {e}"))?;
    if !["all", "include", "exclude", "window"].contains(&route.mode.as_str())
        || (["include", "exclude"].contains(&route.mode.as_str()) && route.apps.is_empty())
        || route.apps.len() > 256
        || route
            .apps
            .iter()
            .any(|name| name.len() > 260 || name.contains(['/', '\\', '\0']))
    {
        return Err("Seleção de aplicativos inválida.".into());
    }
    let window_pid = if route.mode == "window" {
        Some(window_process(route.window_handle.as_deref().ok_or("Selecione uma janela para capturar o áudio.")?)?)
    } else {
        if route.window_handle.is_some() { return Err("Áudio de janela não autorizado para esta seleção.".into()); }
        None
    };
    drop(input);
    probe()?;
    let stop = Arc::new(AtomicBool::new(false));
    let stdin_stop = stop.clone();
    thread::spawn(move || {
        for line in io::stdin().lock().lines() {
            if line.is_err() || line.as_ref().is_ok_and(|text| text.trim() == "stop") {
                break;
            }
        }
        stdin_stop.store(true, Ordering::SeqCst);
    });
    let (error_tx, error_rx) = mpsc::channel();
    let mut sources: Vec<Source> = Vec::new();
    let mut system = System::new().map_err(|e| e.to_string())?;
    let mut last_refresh = Instant::now() - Duration::from_secs(1);
    let mut started = None;
    let mut sent_frames = 0usize;
    let mut output = io::stdout().lock();
    let result = (|| -> Result<(), String> {
        while !stop.load(Ordering::Relaxed) {
            if last_refresh.elapsed() >= Duration::from_millis(750) {
                let processes = process_table(&mut system);
                let mut active: Vec<_> = sessions()?
                    .into_iter()
                    .filter(|(_, playing)| *playing)
                    .map(|(pid, _)| pid)
                    .collect();
                active.extend(sources.iter().map(|source| source.pid));
                let wanted = if let Some(pid) = window_pid {
                    if window_process(route.window_handle.as_deref().unwrap_or(""))? != pid {
                        return Err("A janela selecionada foi substituída. Selecione-a novamente.".into());
                    }
                    selected_window_roots(&processes,&active,pid,route.owner_pid)
                } else { selected_roots(
                    &processes,
                    &active,
                    &route.mode,
                    &route.apps,
                    route.owner_pid,
                ) };
                sources.retain(|source| wanted.contains(&source.pid));
                for (pid, error) in error_rx.try_iter() {
                    if wanted.contains(&pid) {
                        return Err(format!("A captura do aplicativo parou ({pid}): {error}"));
                    }
                }
                for pid in &wanted {
                    if !sources.iter().any(|source| source.pid == *pid) {
                        sources.push(Source::start(*pid, stop.clone(), error_tx.clone())?);
                    }
                }
                if started.is_none() {
                    eprintln!(
                        "{}",
                        serde_json::json!({"type":"ready","sampleRate":RATE,"channels":CHANNELS})
                    );
                    started = Some(Instant::now());
                }
                last_refresh = Instant::now();
            }
            let due = started.unwrap().elapsed().as_secs_f64() * RATE as f64;
            if due as usize > sent_frames + RATE / 2 {
                sent_frames = due as usize - FRAMES * 2;
            }
            while sent_frames + FRAMES <= due as usize {
                let mut mixed = [0f32; FRAMES * CHANNELS];
                for source in &sources {
                    let mut buffer = source
                        .samples
                        .lock()
                        .map_err(|_| "Buffer de áudio indisponível".to_string())?;
                    for value in &mut mixed {
                        if let Some(sample) = buffer.pop_front() {
                            *value += sample;
                        } else {
                            break;
                        }
                    }
                }
                let mut packet = [0u8; FRAMES * CHANNELS * 4];
                for (sample, bytes) in mixed.iter().zip(packet.chunks_exact_mut(4)) {
                    bytes.copy_from_slice(&sample.clamp(-1.0, 1.0).to_le_bytes());
                }
                output.write_all(&packet).map_err(|e| e.to_string())?;
                output.flush().map_err(|e| e.to_string())?;
                sent_frames += FRAMES;
            }
            thread::sleep(Duration::from_millis(3));
        }
        Ok(())
    })();
    stop.store(true, Ordering::SeqCst);
    drop(sources);
    result
}
// Time-limited diagnostic command; never used by the application's normal UI.
pub fn tone(frequency: f64, seconds: u64) -> Result<(), String> {
    let enumerator = DeviceEnumerator::new().map_err(|e| e.to_string())?;
    let device = enumerator
        .get_default_device(&Direction::Render)
        .map_err(|e| e.to_string())?;
    let mut client = device.get_iaudioclient().map_err(|e| e.to_string())?;
    let format = WaveFormat::new(32, 32, &SampleType::Float, RATE, CHANNELS, None);
    let (period, _) = client.get_device_period().map_err(|e| e.to_string())?;
    client
        .initialize_client(
            &format,
            &Direction::Render,
            &StreamMode::EventsShared {
                autoconvert: true,
                buffer_duration_hns: period,
            },
        )
        .map_err(|e| e.to_string())?;
    let event = client.set_get_eventhandle().map_err(|e| e.to_string())?;
    let render = client.get_audiorenderclient().map_err(|e| e.to_string())?;
    let start = Instant::now();
    let mut frame = 0usize;
    client.start_stream().map_err(|e| e.to_string())?;
    while start.elapsed() < Duration::from_secs(seconds.min(120)) {
        let frames = client
            .get_available_space_in_frames()
            .map_err(|e| e.to_string())? as usize;
        let mut bytes = Vec::with_capacity(frames * CHANNELS * 4);
        for _ in 0..frames {
            let sample = ((frame as f64 * frequency * std::f64::consts::TAU / RATE as f64).sin()
                * 0.01) as f32;
            for _ in 0..CHANNELS {
                bytes.extend_from_slice(&sample.to_le_bytes());
            }
            frame += 1;
        }
        if frames > 0 {
            render
                .write_to_device(frames, &bytes, None)
                .map_err(|e| e.to_string())?;
        }
        let _ = event.wait_for_event(100);
    }
    client.stop_stream().map_err(|e| e.to_string())
}
