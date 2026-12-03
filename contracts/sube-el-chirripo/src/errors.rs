use soroban_sdk::contracterror;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    /// The trail must be 0, 1 or 2.
    InvalidTrail = 1,
    /// The flag style must be in 0..6.
    InvalidFlag = 2,
}
