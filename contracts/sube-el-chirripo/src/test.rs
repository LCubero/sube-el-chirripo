#![cfg(test)]
extern crate std;

use soroban_sdk::{
    symbol_short,
    testutils::{
        storage::{Instance as _, Persistent as _, Temporary as _},
        Address as _, AuthorizedFunction, AuthorizedInvocation, Ledger,
    },
    Address, Env, IntoVal,
};

use crate::storage::{
    DataKey, CLIMB_WINDOW, DAY_IN_LEDGERS, LONG_TTL_EXTEND_TO, LONG_TTL_THRESHOLD,
};
use crate::{Error, SubeElChirripo, SubeElChirripoClient, Turn, SUMMIT_CAMP};

const MAX_PLAYS: u32 = 300;

fn setup<'a>() -> (Env, SubeElChirripoClient<'a>, Address) {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|li| {
        li.sequence_number = 100;
        li.min_temp_entry_ttl = 16;
        li.min_persistent_entry_ttl = 4_096;
        li.max_entry_ttl = 3_110_400;
    });
    let id = env.register(SubeElChirripo, ());
    let client = SubeElChirripoClient::new(&env, &id);
    let player = Address::generate(&env);
    (env, client, player)
}

/// Plays until a turn climbs without reaching the summit.
fn play_until_advanced(client: &SubeElChirripoClient, player: &Address) -> Turn {
    for i in 0..MAX_PLAYS {
        let turn = client.play(player, &(i % 3));
        if turn.advanced && !turn.summit {
            return turn;
        }
    }
    panic!("no advance in {MAX_PLAYS} plays");
}

fn play_until_summit(client: &SubeElChirripoClient, player: &Address) -> Turn {
    for i in 0..MAX_PLAYS {
        let turn = client.play(player, &(i % 3));
        if turn.summit {
            return turn;
        }
    }
    panic!("no summit in {MAX_PLAYS} plays");
}

#[test]
fn safe_trail_climbs_and_landslide_stays() {
    let (_env, client, player) = setup();
    for i in 0..60 {
        let before = client.climb(&player).camp;
        let turn = client.play(&player, &(i % 3));

        assert!(turn.landslide < 3);
        assert_eq!(turn.advanced, turn.trail != turn.landslide);
        if turn.summit {
            assert_eq!(before, SUMMIT_CAMP - 1);
            assert!(turn.advanced);
            assert_eq!(turn.camp, SUMMIT_CAMP);
            assert_eq!(client.climb(&player).camp, 0);
        } else {
            assert_eq!(turn.camp, before + u32::from(turn.advanced));
            assert_eq!(client.climb(&player).camp, turn.camp);
        }
    }
}

#[test]
fn invalid_trail_is_rejected_and_changes_nothing() {
    let (_env, client, player) = setup();
    play_until_advanced(&client, &player);
    let climb_before = client.climb(&player);

    assert_eq!(client.try_play(&player, &3), Err(Ok(Error::InvalidTrail)));
    assert_eq!(client.climb(&player), climb_before);
    assert_eq!(client.flags(&player), 0);
    assert_eq!(client.total_summits(), 0);
}

#[test]
fn play_requires_player_auth() {
    let (env, client, player) = setup();
    client.play(&player, &1);

    assert_eq!(
        env.auths(),
        std::vec![(
            player.clone(),
            AuthorizedInvocation {
                function: AuthorizedFunction::Contract((
                    client.address.clone(),
                    symbol_short!("play"),
                    (player.clone(), 1u32).into_val(&env),
                )),
                sub_invocations: std::vec![],
            }
        )]
    );
}

#[test]
fn climb_expires_after_the_window() {
    let (env, client, player) = setup();
    let turn = play_until_advanced(&client, &player);
    assert_eq!(turn.expires_ledger, env.ledger().sequence() + CLIMB_WINDOW);

    // Anyone can extend a TTL, so keep the entry alive past the deadline:
    // the game rule must still end the climb on its own.
    let key = DataKey::Climb(player.clone());
    env.as_contract(&client.address, || {
        env.storage()
            .temporary()
            .extend_ttl(&key, 3 * CLIMB_WINDOW, 3 * CLIMB_WINDOW)
    });

    // Last valid ledger: the climb is still there.
    env.ledger().set_sequence_number(turn.expires_ledger);
    assert_eq!(client.climb(&player).camp, turn.camp);

    // One ledger later the entry is still stored, but the game rule says
    // you came down the mountain.
    env.ledger().set_sequence_number(turn.expires_ledger + 1);
    let stored = env.as_contract(&client.address, || env.storage().temporary().has(&key));
    assert!(stored);
    assert_eq!(client.climb(&player).camp, 0);
    let next = client.play(&player, &0);
    assert_eq!(next.camp, u32::from(next.advanced));
}

#[test]
fn temporary_climb_is_deleted_after_its_ttl() {
    let (env, client, player) = setup();
    let turn = play_until_advanced(&client, &player);
    let key = DataKey::Climb(player.clone());

    let ttl = env.as_contract(&client.address, || env.storage().temporary().get_ttl(&key));
    assert_eq!(ttl, CLIMB_WINDOW);

    env.ledger()
        .set_sequence_number(turn.expires_ledger + CLIMB_WINDOW + 1);
    let still_there = env.as_contract(&client.address, || env.storage().temporary().has(&key));
    assert!(!still_there);
    assert_eq!(client.climb(&player).camp, 0);
}

#[test]
fn summit_plants_a_flag_and_keeps_it_alive() {
    let (env, client, player) = setup();
    let turn = play_until_summit(&client, &player);

    assert_eq!(turn.camp, SUMMIT_CAMP);
    assert_eq!(turn.expires_ledger, 0);
    assert_eq!(turn.flags, 1);
    assert_eq!(client.flags(&player), 1);
    assert_eq!(client.total_summits(), 1);
    assert_eq!(client.climb(&player).camp, 0);

    let flags_key = DataKey::Flags(player.clone());
    let climb_key = DataKey::Climb(player.clone());
    env.as_contract(&client.address, || {
        assert_eq!(
            env.storage().persistent().get_ttl(&flags_key),
            LONG_TTL_EXTEND_TO
        );
        assert!(!env.storage().temporary().has(&climb_key));
        assert!(env.storage().instance().get_ttl() >= LONG_TTL_THRESHOLD);
    });
}

#[test]
fn playing_renews_the_flags_ttl() {
    let (env, client, player) = setup();
    play_until_summit(&client, &player);
    let key = DataKey::Flags(player.clone());

    // Two days later fewer than 29 days remain, so the next turn extends to 30 again.
    let later = env.ledger().sequence() + 2 * DAY_IN_LEDGERS;
    env.ledger().set_sequence_number(later);
    let ttl_before = env.as_contract(&client.address, || env.storage().persistent().get_ttl(&key));
    assert_eq!(ttl_before, LONG_TTL_EXTEND_TO - 2 * DAY_IN_LEDGERS);

    client.play(&player, &0);
    let ttl_after = env.as_contract(&client.address, || env.storage().persistent().get_ttl(&key));
    assert_eq!(ttl_after, LONG_TTL_EXTEND_TO);
    assert_eq!(client.flags(&player), 1);
}
