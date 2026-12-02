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

fn play_until_summit(client: &SubeElChirripoClient, player: &Address, trail: u32) -> Turn {
    for turns in 1..=MAX_PLAYS {
        let turn = client.play(player, &trail);
        assert_eq!(turn.turns, turns);
        if turn.summit {
            return turn;
        }
    }
    panic!("no summit in {MAX_PLAYS} plays");
}

#[test]
fn trail_rules_match_every_die_face() {
    for (trail, gain, threshold, penalty) in [(0, 1, 1, 0), (1, 2, 2, 0), (2, 3, 3, 1)] {
        let (_env, client, player) = setup();
        let mut faces = [false; 6];
        let mut saw_penalty_above_zero = false;
        let mut saw_clamped_gain = false;
        for _ in 0..MAX_PLAYS {
            let before = client.climb(&player);
            let turn = client.play(&player, &trail);
            assert_eq!(turn.trail, trail);
            assert!((1..=6).contains(&turn.roll));
            faces[(turn.roll - 1) as usize] = true;
            let landslide = turn.roll <= threshold;
            let camp = if landslide {
                saw_penalty_above_zero |= penalty > 0 && before.camp > 0;
                before.camp.saturating_sub(penalty)
            } else {
                saw_clamped_gain |= before.camp + gain > SUMMIT_CAMP;
                (before.camp + gain).min(SUMMIT_CAMP)
            };
            assert_eq!(turn.landslide, landslide);
            assert_eq!(turn.camp_before, before.camp);
            assert_eq!(turn.camp, camp);
            assert_eq!(turn.turns, before.turns + 1);
            assert_eq!(turn.summit, camp == SUMMIT_CAMP);
            let after = client.climb(&player);
            if turn.summit {
                assert_eq!((after.camp, after.expires_ledger, after.turns), (0, 0, 0));
            } else {
                assert_eq!(
                    (after.camp, after.expires_ledger, after.turns),
                    (camp, turn.expires_ledger, turn.turns)
                );
            }
        }
        assert!(faces.into_iter().all(|seen| seen));
        if trail == 2 {
            assert!(saw_penalty_above_zero);
            assert!(saw_clamped_gain);
        }
    }
}

#[test]
fn atajo_landslide_at_base_stays_at_base() {
    let (_env, client, player) = setup();
    for _ in 0..MAX_PLAYS {
        let turn = client.play(&player, &2);
        if turn.camp_before == 0 && turn.roll <= 3 {
            assert!(turn.landslide);
            assert_eq!(turn.camp, 0);
            return;
        }
    }
    panic!("no Atajo landslide at base");
}

#[test]
fn invalid_trail_is_rejected_and_changes_nothing() {
    let (_env, client, player) = setup();
    client.play(&player, &0);
    let climb_before = client.climb(&player);

    assert_eq!(client.try_play(&player, &3), Err(Ok(Error::InvalidTrail)));
    assert_eq!(client.climb(&player), climb_before);
    assert_eq!(client.flags(&player), 0);
    assert_eq!(client.total_summits(), 0);
    assert_eq!(client.best(&player), 0);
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
    let turn = (0..MAX_PLAYS)
        .map(|_| client.play(&player, &0))
        .find(|turn| turn.camp > 0)
        .expect("Seguro never advanced");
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
    let live = client.climb(&player);
    assert_eq!((live.camp, live.turns), (turn.camp, turn.turns));

    // One ledger later the entry is still stored, but the game rule says
    // you came down the mountain.
    env.ledger().set_sequence_number(turn.expires_ledger + 1);
    let stored = env.as_contract(&client.address, || env.storage().temporary().has(&key));
    assert!(stored);
    let expired = client.climb(&player);
    assert_eq!(
        (expired.camp, expired.expires_ledger, expired.turns),
        (0, 0, 0)
    );
    let next = client.play(&player, &0);
    assert_eq!(next.camp_before, 0);
    assert_eq!(next.camp, u32::from(!next.landslide));
    assert_eq!(next.turns, 1);
}

#[test]
fn temporary_climb_is_deleted_after_its_ttl() {
    let (env, client, player) = setup();
    let turn = client.play(&player, &0);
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
fn summit_updates_counters_and_keeps_the_fastest_climb() {
    let (env, client, player) = setup();
    assert_eq!(client.best(&player), 0);
    // Normal needs three safe turns. Stay with it until the record is under
    // six turns so Seguro is guaranteed to be slower.
    let first = play_until_summit(&client, &player, 1);
    assert_eq!(first.camp, SUMMIT_CAMP);
    assert_eq!(first.expires_ledger, 0);
    assert_eq!(first.flags, 1);
    assert_eq!(client.flags(&player), 1);
    assert_eq!(client.total_summits(), 1);
    assert_eq!(first.best, first.turns);
    assert_eq!(client.best(&player), first.turns);
    let climb = client.climb(&player);
    assert_eq!((climb.camp, climb.expires_ledger, climb.turns), (0, 0, 0));
    env.as_contract(&client.address, || {
        assert!(!env
            .storage()
            .temporary()
            .has(&DataKey::Climb(player.clone())));
        assert!(env.storage().instance().get_ttl() >= LONG_TTL_THRESHOLD);
    });

    let mut best = first.best;
    for _ in 0..20 {
        if best < 6 {
            break;
        }
        let turn = play_until_summit(&client, &player, 1);
        best = best.min(turn.turns);
        assert_eq!(turn.best, best);
    }
    assert!((3..6).contains(&best));
    let slower = play_until_summit(&client, &player, 0);
    assert!(slower.turns > best);
    assert_eq!(slower.best, best);
    assert_eq!(client.best(&player), best);

    for _ in 0..40 {
        let faster = play_until_summit(&client, &player, 2);
        assert_eq!(faster.best, best.min(faster.turns));
        assert_eq!(client.best(&player), faster.best);
        if faster.turns < best {
            return;
        }
    }
    panic!("no faster climb");
}

#[test]
fn playing_renews_flags_and_best_ttl() {
    let (env, client, player) = setup();
    let summit = play_until_summit(&client, &player, 0);
    let keys = [
        DataKey::Flags(player.clone()),
        DataKey::Best(player.clone()),
    ];
    let ttl = |key| env.as_contract(&client.address, || env.storage().persistent().get_ttl(key));
    for key in &keys {
        assert_eq!(ttl(key), LONG_TTL_EXTEND_TO);
    }

    env.ledger()
        .set_sequence_number(env.ledger().sequence() + 2 * DAY_IN_LEDGERS);
    for key in &keys {
        assert_eq!(ttl(key), LONG_TTL_EXTEND_TO - 2 * DAY_IN_LEDGERS);
    }

    let turn = client.play(&player, &0);
    for key in &keys {
        assert_eq!(ttl(key), LONG_TTL_EXTEND_TO);
    }
    assert_eq!(turn.flags, 1);
    assert_eq!(turn.best, summit.turns);
    assert_eq!(client.flags(&player), 1);
    assert_eq!(client.best(&player), summit.turns);
}

#[test]
fn each_player_keeps_their_own_record() {
    let (env, client, alice) = setup();
    let bob = Address::generate(&env);

    let alice_summit = play_until_summit(&client, &alice, 1);
    assert_eq!(client.best(&alice), alice_summit.turns);
    assert_eq!(client.best(&bob), 0);
    assert_eq!(client.flags(&bob), 0);

    let bob_summit = play_until_summit(&client, &bob, 0);
    assert_eq!(client.best(&bob), bob_summit.turns);
    assert_eq!(client.best(&alice), alice_summit.turns);
    assert_eq!(client.flags(&alice), 1);
    assert_eq!(client.flags(&bob), 1);
    assert_eq!(client.total_summits(), 2);
}
