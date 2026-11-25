//! Real re-randomized FROST over RedPallas, isolated in a single-browser rehearsal.
//! Trusted-dealer key generation is deliberate: this is not distributed custody.
use reddsa::frost::redpallas as frost;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use wasm_bindgen::prelude::*;

const SUITE: &str = "FROST-RedPallas-BLAKE2b512";
const MAX_MESSAGE: usize = 2048;
pub const MAX_TRANSCRIPT_BYTES: usize = 64 * 1024;
type Outcome<T> = Result<T, String>;
fn error(e: impl std::fmt::Display) -> String {
    e.to_string()
}
fn json(value: &impl Serialize) -> Outcome<String> {
    serde_json::to_string(value).map_err(error)
}

#[derive(Serialize)]
struct SignerView {
    id: u16,
    verifying_share: String,
    commitment: Option<String>,
    signature_share: Option<String>,
}

#[derive(Serialize)]
struct Snapshot {
    stage: u8,
    group_key: String,
    randomized_key: Option<String>,
    signers: Vec<SignerView>,
    active_signers: Vec<u16>,
    message: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Transcript {
    pub format: String,
    pub version: u8,
    pub suite: String,
    pub message: String,
    pub randomized_verifying_key: String,
    pub signature: String,
    pub signer_ids: Vec<u16>,
    pub threshold: u16,
    pub total_signers: u16,
    pub context: String,
}

#[derive(Debug, Serialize)]
pub struct Verification {
    pub valid: bool,
    pub message: String,
    pub randomized_verifying_key: String,
    pub note: String,
}

/// Checks a message/signature/key tuple with the ordinary RedDSA verifier.
/// Signer identities, threshold, and context are untrusted annotations.
pub fn verify_export(input: &str) -> Outcome<Verification> {
    if input.len() > MAX_TRANSCRIPT_BYTES {
        return Err("Transcript exceeds 64 KiB.".into());
    }
    let transcript: Transcript = serde_json::from_str(input)
        .map_err(|_| "Not a FROST Drill public transcript.".to_string())?;
    if transcript.format != "frost-drill-public-transcript"
        || transcript.version != 1
        || transcript.suite != SUITE
    {
        return Err("Unsupported transcript format, version, or signing scheme.".into());
    }
    if transcript.message.len() > MAX_MESSAGE {
        return Err("Message exceeds 2048 UTF-8 bytes.".into());
    }
    let pk: [u8; 32] = hex::decode(&transcript.randomized_verifying_key)
        .map_err(error)?
        .try_into()
        .map_err(|_| "Public key must contain 32 bytes.".to_string())?;
    let sig: [u8; 64] = hex::decode(&transcript.signature)
        .map_err(error)?
        .try_into()
        .map_err(|_| "Signature must contain 64 bytes.".to_string())?;
    let verifier =
        reddsa::VerificationKey::<reddsa::orchard::SpendAuth>::try_from(pk).map_err(error)?;
    let signature = reddsa::Signature::<reddsa::orchard::SpendAuth>::from(sig);
    Ok(Verification {
        valid: verifier.verify(transcript.message.as_bytes(), &signature).is_ok(),
        message: transcript.message,
        randomized_verifying_key: transcript.randomized_verifying_key,
        note: "Checks only the included message, signature, and randomized public key. Compare the key through a trusted channel. Signer identities and threshold annotations are not authenticated; this is not proof of a Zcash payment.".into(),
    })
}

#[derive(Serialize)]
struct Attempt {
    mode: String,
    aggregated: bool,
    valid: bool,
    signature: Option<String>,
    detail: String,
    transcript: Option<Transcript>,
}

struct Lab {
    keys: BTreeMap<frost::Identifier, frost::keys::KeyPackage>,
    public: frost::keys::PublicKeyPackage,
    stage: u8,
    active: Vec<u16>,
    message: String,
    package: Option<frost::SigningPackage>,
    nonces: BTreeMap<frost::Identifier, frost::round1::SigningNonces>,
    shares: BTreeMap<frost::Identifier, frost::round2::SignatureShare>,
    params: Option<frost::rerandomized::RandomizedParams>,
    seed: Option<Vec<u8>>,
}

impl Lab {
    fn new() -> Outcome<Self> {
        let (shares, public) = frost::keys::generate_with_dealer(
            3,
            2,
            frost::keys::IdentifierList::Default,
            &mut rand::rngs::OsRng,
        )
        .map_err(error)?;
        let keys = shares
            .into_iter()
            .map(|(id, share)| frost::keys::KeyPackage::try_from(share).map(|key| (id, key)))
            .collect::<Result<BTreeMap<_, _>, _>>()
            .map_err(error)?;
        Ok(Self {
            keys,
            public,
            stage: 1,
            active: vec![],
            message: String::new(),
            package: None,
            nonces: BTreeMap::new(),
            shares: BTreeMap::new(),
            params: None,
            seed: None,
        })
    }

    fn snapshot(&self) -> Outcome<Snapshot> {
        let mut signers = vec![];
        for id in 1u16..=3 {
            let identifier = id.try_into().map_err(error)?;
            signers.push(SignerView {
                id,
                verifying_share: hex::encode(
                    self.keys[&identifier]
                        .verifying_share()
                        .serialize()
                        .map_err(error)?,
                ),
                commitment: self
                    .package
                    .as_ref()
                    .and_then(|p| p.signing_commitments().get(&identifier))
                    .map(|c| c.serialize().map(hex::encode))
                    .transpose()
                    .map_err(error)?,
                signature_share: self
                    .shares
                    .get(&identifier)
                    .map(|s| hex::encode(s.serialize())),
            });
        }
        Ok(Snapshot {
            stage: self.stage,
            group_key: hex::encode(self.public.verifying_key().serialize().map_err(error)?),
            randomized_key: self
                .params
                .as_ref()
                .map(|p| p.randomized_verifying_key().serialize().map(hex::encode))
                .transpose()
                .map_err(error)?,
            signers,
            active_signers: self.active.clone(),
            message: self.message.clone(),
        })
    }

    fn commit(&mut self, ids: Vec<u16>, message: String) -> Outcome<Snapshot> {
        if self.stage != 1 {
            return Err("Start a fresh round before making new commitments.".into());
        }
        if message.trim().is_empty() || message.len() > MAX_MESSAGE {
            return Err("Enter a message from 1 to 2048 UTF-8 bytes.".into());
        }
        let unique: BTreeSet<_> = ids.iter().copied().collect();
        if ids.len() != unique.len()
            || !(2..=3).contains(&ids.len())
            || ids.iter().any(|id| !(1..=3).contains(id))
        {
            return Err("Choose two or three distinct signers from Alice, Bob, and Carol.".into());
        }
        let mut commitments = BTreeMap::new();
        let mut nonces = BTreeMap::new();
        for id in &ids {
            let identifier = (*id).try_into().map_err(error)?;
            let (nonce, commitment) = frost::round1::commit(
                self.keys[&identifier].signing_share(),
                &mut rand::rngs::OsRng,
            );
            nonces.insert(identifier, nonce);
            commitments.insert(identifier, commitment);
        }
        let package = frost::SigningPackage::new(commitments, message.as_bytes());
        let (params, seed) = frost::rerandomized::RandomizedParams::new_from_commitments(
            self.public.verifying_key(),
            package.signing_commitments(),
            &mut rand::rngs::OsRng,
        )
        .map_err(error)?;
        self.nonces = nonces;
        self.params = Some(params);
        self.seed = Some(seed);
        self.package = Some(package);
        self.active = ids;
        self.message = message;
        self.stage = 2;
        self.snapshot()
    }

    fn sign(&mut self) -> Outcome<Snapshot> {
        if self.stage != 2 {
            return Err("Generate fresh commitments first. Nonces can only be used once.".into());
        }
        let package = self.package.as_ref().ok_or("No signing package.")?;
        let seed = self
            .seed
            .take()
            .ok_or("Randomizer seed has already been consumed.")?;
        // Remove nonces before signing, including on errors: never retry with consumed nonces.
        let nonces = std::mem::take(&mut self.nonces);
        self.stage = 0;
        for (id, nonce) in nonces {
            let share = frost::rerandomized::sign_with_randomizer_seed(
                package,
                &nonce,
                &self.keys[&id],
                &seed,
            )
            .map_err(error)?;
            self.shares.insert(id, share);
        }
        self.stage = 3;
        self.snapshot()
    }

    fn attempt(&self, mode: &str, changed_message: &str) -> Outcome<Attempt> {
        if self.stage != 3 {
            return Err("Produce the signature shares first.".into());
        }
        if !["honest", "missing", "corrupt", "message"].contains(&mode) {
            return Err("Unknown experiment.".into());
        }
        if changed_message.len() > MAX_MESSAGE {
            return Err("Message exceeds 2048 UTF-8 bytes.".into());
        }
        let mut shares = self.shares.clone();
        if mode == "missing" {
            shares.pop_last();
        }
        if mode == "corrupt" {
            let id = *shares.keys().next().ok_or("No signature shares.")?;
            shares.insert(
                id,
                frost::round2::SignatureShare::deserialize(&[0u8; 32]).map_err(error)?,
            );
        }
        let package = self.package.as_ref().ok_or("No signing package.")?;
        let params = self.params.as_ref().ok_or("No randomized parameters.")?;
        let signature = match frost::rerandomized::aggregate(package, &shares, &self.public, params)
        {
            Ok(signature) => signature,
            Err(err) => {
                return Ok(Attempt {
                    mode: mode.into(),
                    aggregated: false,
                    valid: false,
                    signature: None,
                    detail: format!("FROST aggregation rejected this set: {err}"),
                    transcript: None,
                })
            }
        };
        let key = hex::encode(
            params
                .randomized_verifying_key()
                .serialize()
                .map_err(error)?,
        );
        let signature = hex::encode(signature.serialize().map_err(error)?);
        let transcript = Transcript { format: "frost-drill-public-transcript".into(), version: 1, suite: SUITE.into(),
            message: if mode == "message" { changed_message.into() } else { self.message.clone() },
            randomized_verifying_key: key, signature: signature.clone(), signer_ids: self.active.clone(),
            threshold: 2, total_signers: 3,
            context: "Single-browser trusted-dealer rehearsal; annotations do not prove participation or payment.".into() };
        let verified = verify_export(&json(&transcript)?)?;
        Ok(Attempt {
            mode: mode.into(),
            aggregated: true,
            valid: verified.valid,
            signature: Some(signature),
            detail: if verified.valid {
                "The ordinary RedDSA verifier accepted the message and threshold signature.".into()
            } else {
                "The signature is valid for the original message, but the ordinary RedDSA verifier rejected the edited message.".into()
            },
            transcript: if verified.valid {
                Some(transcript)
            } else {
                None
            },
        })
    }

    fn reset_round(&mut self) -> Outcome<Snapshot> {
        self.nonces.clear();
        self.shares.clear();
        self.params = None;
        self.seed = None;
        self.package = None;
        self.message.clear();
        self.active.clear();
        self.stage = 1;
        self.snapshot()
    }
}

#[wasm_bindgen]
pub struct Drill {
    lab: Lab,
}

#[wasm_bindgen]
impl Drill {
    #[wasm_bindgen(constructor)]
    pub fn new() -> Result<Drill, JsValue> {
        Lab::new()
            .map(|lab| Drill { lab })
            .map_err(|e| JsValue::from_str(&e))
    }
    pub fn snapshot(&self) -> Result<String, JsValue> {
        self.lab
            .snapshot()
            .and_then(|s| json(&s))
            .map_err(|e| JsValue::from_str(&e))
    }
    pub fn commit(&mut self, ids: &str, message: &str) -> Result<String, JsValue> {
        serde_json::from_str(ids)
            .map_err(error)
            .and_then(|ids| self.lab.commit(ids, message.into()))
            .and_then(|s| json(&s))
            .map_err(|e| JsValue::from_str(&e))
    }
    pub fn sign(&mut self) -> Result<String, JsValue> {
        self.lab
            .sign()
            .and_then(|s| json(&s))
            .map_err(|e| JsValue::from_str(&e))
    }
    pub fn attempt(&self, mode: &str, message: &str) -> Result<String, JsValue> {
        self.lab
            .attempt(mode, message)
            .and_then(|s| json(&s))
            .map_err(|e| JsValue::from_str(&e))
    }
    pub fn reset_round(&mut self) -> Result<String, JsValue> {
        self.lab
            .reset_round()
            .and_then(|s| json(&s))
            .map_err(|e| JsValue::from_str(&e))
    }
}

#[wasm_bindgen]
pub fn verify_transcript(input: &str) -> Result<String, JsValue> {
    verify_export(input)
        .and_then(|s| json(&s))
        .map_err(|e| JsValue::from_str(&e))
}

#[cfg(test)]
mod tests {
    use super::*;
    fn signed(ids: Vec<u16>) -> Lab {
        let mut lab = Lab::new().unwrap();
        lab.commit(ids, "Approve the community workshop".into())
            .unwrap();
        lab.sign().unwrap();
        lab
    }
    #[test]
    fn all_pairs_and_full_group_verify_with_ordinary_reddsa() {
        for ids in [vec![1, 2], vec![1, 3], vec![2, 3], vec![1, 2, 3]] {
            assert!(signed(ids).attempt("honest", "").unwrap().valid);
        }
    }
    #[test]
    fn missing_share_rejected_by_aggregation() {
        assert!(
            !signed(vec![1, 2])
                .attempt("missing", "")
                .unwrap()
                .aggregated
        );
    }
    #[test]
    fn corrupt_share_rejected_by_aggregation() {
        assert!(
            !signed(vec![1, 2])
                .attempt("corrupt", "")
                .unwrap()
                .aggregated
        );
    }
    #[test]
    fn changed_message_rejected_by_verifier() {
        let result = signed(vec![1, 2])
            .attempt("message", "Pay a different proposal")
            .unwrap();
        assert!(result.aggregated);
        assert!(!result.valid);
    }
    #[test]
    fn nonce_cannot_be_signed_twice() {
        assert!(signed(vec![1, 2]).sign().is_err());
    }
    #[test]
    fn invalid_and_duplicate_signers_rejected() {
        for ids in [
            vec![1],
            vec![1, 1],
            vec![0, 1],
            vec![1, 4],
            vec![1, 2, 3, 4],
        ] {
            assert!(Lab::new().unwrap().commit(ids, "message".into()).is_err());
        }
    }
    #[test]
    fn blank_and_oversized_messages_rejected() {
        for message in [" ".into(), "🛡".repeat(1000)] {
            assert!(Lab::new().unwrap().commit(vec![1, 2], message).is_err());
        }
    }
    #[test]
    fn round_reset_keeps_group_but_refreshes_commitments_and_randomizer() {
        let mut lab = signed(vec![1, 2]);
        let before = lab.snapshot().unwrap();
        lab.reset_round().unwrap();
        let after = lab.commit(vec![1, 3], "new proposal".into()).unwrap();
        assert_eq!(before.group_key, after.group_key);
        assert_ne!(before.randomized_key, after.randomized_key);
        assert_ne!(before.signers[0].commitment, after.signers[0].commitment);
    }
    #[test]
    fn exported_transcript_verifies_and_tampering_fails() {
        let mut transcript = signed(vec![1, 2])
            .attempt("honest", "")
            .unwrap()
            .transcript
            .unwrap();
        assert!(verify_export(&json(&transcript).unwrap()).unwrap().valid);
        transcript.message.push('!');
        assert!(!verify_export(&json(&transcript).unwrap()).unwrap().valid);
    }
    #[test]
    fn transcript_metadata_is_explicitly_not_authenticated() {
        let mut transcript = signed(vec![1, 2])
            .attempt("honest", "")
            .unwrap()
            .transcript
            .unwrap();
        transcript.signer_ids = vec![3];
        let result = verify_export(&json(&transcript).unwrap()).unwrap();
        assert!(result.valid);
        assert!(result.note.contains("not authenticated"));
    }
    #[test]
    fn malformed_exports_rejected_without_panics() {
        for text in ["{}", "[]", "null", "not json", &"x".repeat(65537)] {
            assert!(verify_export(text).is_err());
        }
        let mut t = signed(vec![1, 2])
            .attempt("honest", "")
            .unwrap()
            .transcript
            .unwrap();
        t.version = 99;
        assert!(verify_export(&json(&t).unwrap()).is_err());
        t.version = 1;
        t.signature = "aa".into();
        assert!(verify_export(&json(&t).unwrap()).is_err());
    }
}
