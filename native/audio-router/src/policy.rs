use std::collections::{HashMap, HashSet};

#[derive(Clone, Debug)]
pub struct ProcessInfo {
    pub pid: u32,
    pub parent: Option<u32>,
    pub name: String,
}

pub fn selected_roots(
    processes: &[ProcessInfo],
    active: &[u32],
    mode: &str,
    apps: &[String],
    owner: u32,
) -> Vec<u32> {
    if !["all", "include", "exclude"].contains(&mode) {
        return Vec::new();
    }
    let names: HashSet<_> = apps.iter().map(|name| name.trim().to_lowercase()).collect();
    if (mode == "include" || mode == "exclude") && names.is_empty() {
        return Vec::new();
    }
    let index: HashMap<_, _> = processes
        .iter()
        .map(|process| (process.pid, process))
        .collect();
    let ancestors = |pid: u32| {
        let mut result = Vec::new();
        let mut current = Some(pid);
        while let Some(id) = current {
            if result.len() >= 64 || result.contains(&id) {
                break;
            }
            result.push(id);
            current = index.get(&id).and_then(|process| process.parent);
        }
        result
    };
    // FxSound re-renders the complete device mix. Capturing it would duplicate
    // every original application and reintroduce explicitly excluded audio.
    let blocked = |pid: u32| {
        ancestors(pid).iter().any(|id| {
            *id == owner
                || index.get(id).is_some_and(|process| {
                    process.name.eq_ignore_ascii_case("fxsound.exe")
                        || (mode == "exclude" && names.contains(&process.name.to_lowercase()))
                })
        })
    };
    let forbidden: Vec<_> = processes
        .iter()
        .filter(|process| blocked(process.pid))
        .map(|process| ancestors(process.pid))
        .collect();
    let candidates: HashSet<_> = active
        .iter()
        .copied()
        .filter(|pid| {
            *pid != 0
                && index.contains_key(pid)
                && !blocked(*pid)
                && (mode != "include"
                    || ancestors(*pid).iter().any(|id| {
                        index
                            .get(id)
                            .is_some_and(|process| names.contains(&process.name.to_lowercase()))
                    }))
                && !forbidden.iter().any(|family| family.contains(pid))
        })
        .collect();
    let mut roots: Vec<_> = candidates
        .iter()
        .copied()
        .filter(|pid| {
            !ancestors(*pid)
                .iter()
                .skip(1)
                .any(|parent| candidates.contains(parent))
        })
        .collect();
    roots.sort_unstable();
    roots
}

/// Window audio is bound to a live process tree, never to an executable name
/// shared by unrelated application instances.
pub fn selected_window_roots(processes: &[ProcessInfo], active: &[u32], target: u32, owner: u32) -> Vec<u32> {
    let index: HashMap<_,_> = processes.iter().map(|p|(p.pid,p)).collect();
    if target == 0 || !index.contains_key(&target) { return Vec::new(); }
    let relevant: Vec<_> = active.iter().copied().filter(|pid| {
        let mut current=Some(*pid);
        let mut seen=HashSet::new();
        while let Some(id)=current {
            if !seen.insert(id) || seen.len()>64 { break; }
            if id==target { return true; }
            current=index.get(&id).and_then(|p|p.parent);
        }
        false
    }).collect();
    selected_roots(processes,&relevant,"all",&[],owner)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn window_selection_keeps_only_its_process_family_even_when_another_instance_has_the_same_name() {
        let mut list=processes();
        list.push(ProcessInfo{pid:99,parent:None,name:"Music.exe".into()});
        assert_eq!(selected_window_roots(&list,&[10,11,20,21,99],10,30),vec![10]);
        assert_eq!(selected_window_roots(&list,&[21,99],20,30),vec![21]);
        assert!(selected_window_roots(&list,&[10,20,99],999,30).is_empty());
        assert!(selected_window_roots(&list,&[30,31],30,30).is_empty());
    }
    fn processes() -> Vec<ProcessInfo> {
        vec![
            ProcessInfo {
                pid: 10,
                parent: None,
                name: "Music.exe".into(),
            },
            ProcessInfo {
                pid: 11,
                parent: Some(10),
                name: "Music.exe".into(),
            },
            ProcessInfo {
                pid: 20,
                parent: None,
                name: "Discord.exe".into(),
            },
            ProcessInfo {
                pid: 21,
                parent: Some(20),
                name: "audio-helper.exe".into(),
            },
            ProcessInfo {
                pid: 30,
                parent: None,
                name: "electron.exe".into(),
            },
            ProcessInfo {
                pid: 31,
                parent: Some(30),
                name: "electron.exe".into(),
            },
        ]
    }
    #[test]
    fn excludes_a_whole_application_tree_but_preserves_other_apps() {
        assert_eq!(
            selected_roots(
                &processes(),
                &[10, 11, 20, 21, 31],
                "exclude",
                &["DISCORD.EXE".into()],
                30
            ),
            vec![10]
        );
    }
    #[test]
    fn includes_only_the_selected_app_and_deduplicates_children() {
        assert_eq!(
            selected_roots(
                &processes(),
                &[10, 11, 20, 21],
                "include",
                &["music.exe".into()],
                30
            ),
            vec![10]
        );
    }
    #[test]
    fn all_applications_still_excludes_the_owning_vila_process_family() {
        assert_eq!(
            selected_roots(&processes(), &[10, 11, 20, 21, 30, 31], "all", &[], 30),
            vec![10, 20]
        );
    }
    #[test]
    fn does_not_capture_an_allowed_ancestor_that_contains_a_forbidden_child() {
        let mut list = processes();
        list.push(ProcessInfo {
            pid: 12,
            parent: Some(10),
            name: "discord.exe".into(),
        });
        assert_eq!(
            selected_roots(&list, &[10, 11, 12], "exclude", &["discord.exe".into()], 30),
            vec![11]
        );
    }
    #[test]
    fn executable_choice_survives_a_process_restart() {
        let mut list = processes();
        list.retain(|process| process.pid != 10 && process.pid != 11);
        list.push(ProcessInfo {
            pid: 99,
            parent: None,
            name: "music.exe".into(),
        });
        assert_eq!(
            selected_roots(&list, &[99, 20], "include", &["music.exe".into()], 30),
            vec![99]
        );
    }
    #[test]
    fn unknown_or_empty_include_never_becomes_capture_all() {
        assert!(selected_roots(&processes(), &[10, 20], "include", &[], 30).is_empty());
        assert!(selected_roots(&processes(), &[10, 20], "exclude", &[], 30).is_empty());
        assert!(selected_roots(&processes(), &[10, 20], "unknown", &[], 30).is_empty());
    }
    #[test]
    fn does_not_recapture_the_system_mix_from_fxsound() {
        let mut list = processes();
        list.push(ProcessInfo {
            pid: 90,
            parent: None,
            name: "FxSound.exe".into(),
        });
        assert_eq!(
            selected_roots(&list, &[10, 20, 90], "exclude", &["discord.exe".into()], 30),
            vec![10]
        );
    }
}
