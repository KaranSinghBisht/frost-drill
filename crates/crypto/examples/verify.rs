use std::{env, fs, process::ExitCode};
fn main() -> ExitCode {
    let Some(path) = env::args().nth(1) else {
        eprintln!("Usage: cargo run --example verify -- transcript.json");
        return ExitCode::FAILURE;
    };
    let result = fs::read_to_string(path)
        .map_err(|e| e.to_string())
        .and_then(|input| frost_drill_crypto::verify_export(&input));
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
