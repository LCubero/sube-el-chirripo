use soroban_sdk::contracterror;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    /// The card id must be in 0..=6.
    InvalidTrail = 1,
    /// The flag style must be in 0..6.
    InvalidFlag = 2,
    CardNotInHand = 3,
    InvalidNick = 4,
    StaleTurn = 5,
}
