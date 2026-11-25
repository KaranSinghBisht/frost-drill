use std::{env, fs::File, io::Read, process::ExitCode};

fn main() -> ExitCode {
    let Some(path) = env::args().nth(1) else {
        eprintln!("Usage: cargo run --example verify -- transcript.json");
        return ExitCode::FAILURE;
    };
    let mut input = String::new();
    let result = File::open(path)
        .and_then(|file| {
            file.take(frost_drill_crypto::MAX_TRANSCRIPT_BYTES as u64 + 1)
                .read_to_string(&mut input)
        })
        .map_err(|e| e.to_string())
        .and_then(|_| frost_drill_crypto::verify_export(&input));
    match result {
        Ok(report) => {
            println!("{}", serde_json::to_string_pretty(&report).unwrap());
            if report.valid {
                ExitCode::SUCCESS
            } else {
                ExitCode::FAILURE
            }
        }
        Err(error) => {
            eprintln!("{error}");
            ExitCode::FAILURE
        }
    }
}
