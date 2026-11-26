#[cfg(windows)]
mod capture;
mod policy;

fn main() {
    #[cfg(windows)]
    {
        if let Err(error) = wasapi::initialize_mta().ok() {
            eprintln!(
                "{}",
                serde_json::json!({"type":"error","message":error.to_string()})
            );
            std::process::exit(1);
        }
        let args: Vec<_> = std::env::args().collect();
        let result = match args.get(1).map(String::as_str).unwrap_or("probe") {
            "stream" => capture::stream(),
            "list" => {
                let owner = args
                    .get(2)
                    .and_then(|value| value.parse().ok())
                    .unwrap_or(std::process::id());
                capture::probe()
                    .and_then(|_| capture::list_apps(owner))
                    .map(|apps| println!("{}", serde_json::json!({"supported":true,"apps":apps})))
            }
            "tone" => capture::tone(
                args.get(2)
                    .and_then(|value| value.parse().ok())
                    .unwrap_or(440.0),
                args.get(3)
                    .and_then(|value| value.parse().ok())
                    .unwrap_or(5),
            ),
            "ancestors" => capture::ancestor_names(
                args.get(2)
                    .and_then(|value| value.parse().ok())
                    .unwrap_or(std::process::id()),
            )
            .map(|names| println!("{}", serde_json::json!(names))),
            "probe" => capture::probe().map(|_| {
                println!(
                    "{}",
                    serde_json::json!({"supported":true,"sampleRate":48000,"channels":2})
                )
            }),
            _ => Err("Comando de áudio desconhecido".into()),
        };
        wasapi::deinitialize();
        if let Err(error) = result {
            eprintln!("{}", serde_json::json!({"type":"error","message":error}));
            std::process::exit(1);
        }
    }
    #[cfg(not(windows))]
    {
        println!(
            "{}",
            serde_json::json!({ "supported": false, "error": "Windows required" })
        );
        std::process::exit(1);
    }
}
