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
    assert_eq!(client.player(&player).flags, 0);
    assert_eq!(client.totals().summits, 0);
    assert_eq!(client.player(&player).best, 0);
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
    assert_eq!(client.player(&player).best, 0);
    // Normal needs three safe turns. Stay with it until the record is under
    // six turns so Seguro is guaranteed to be slower.
    let first = play_until_summit(&client, &player, 1);
    assert_eq!(first.camp, SUMMIT_CAMP);
    assert_eq!(first.expires_ledger, 0);
    assert_eq!(first.flags, 1);
    assert_eq!(client.player(&player).flags, 1);
    assert_eq!(client.totals().summits, 1);
    assert_eq!(first.best, first.turns);
    assert_eq!(client.player(&player).best, first.turns);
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
    assert_eq!(client.player(&player).best, best);

    for _ in 0..40 {
        let faster = play_until_summit(&client, &player, 2);
        assert_eq!(faster.best, best.min(faster.turns));
        assert_eq!(client.player(&player).best, faster.best);
        if faster.turns < best {
            return;
        }
    }
    panic!("no faster climb");
}

#[test]
fn play_refreshes_footprint_state_with_or_without_summit() {
    let (env, client, player) = setup();
    let key = DataKey::Player(player.clone());
    let ttls = || {
        env.as_contract(&client.address, || {
            assert!(env.storage().persistent().has(&key));
            (
                env.storage().persistent().get_ttl(&key),
                env.storage().instance().get_ttl(),
            )
        })
    };

    // Behavioral proxy for Testnet's Flags outside-footprint incident (55cdb25b…).
    // TTLs alone cannot prove access mode: the actual guard is always writing,
    // even when a non-summit turn leaves a player's stats unchanged.
    let first = client.play(&player, &0);
    assert!(!first.summit);
    assert_eq!(ttls(), (LONG_TTL_EXTEND_TO, LONG_TTL_EXTEND_TO));
    assert_eq!(client.totals().turns, 1);

    for _ in 0..MAX_PLAYS {
        // Approach the renewal threshold, build a short-lived climb, then cross
        // the threshold without crossing the climb's 720-ledger deadline.
        env.ledger()
            .set_sequence_number(env.ledger().sequence() + DAY_IN_LEDGERS - 1);
        let approach = (0..MAX_PLAYS)
            .map(|_| client.play(&player, &2))
            .find(|turn| turn.camp == 3)
            .expect("Atajo never reached camp 3");
        assert!(!approach.summit);
        env.ledger()
            .set_sequence_number(env.ledger().sequence() + 2);
        assert_eq!(ttls(), (LONG_TTL_THRESHOLD - 1, LONG_TTL_THRESHOLD - 1));
        let before = client.totals();
        let turn = client.play(&player, &2);
        assert_eq!(ttls(), (LONG_TTL_EXTEND_TO, LONG_TTL_EXTEND_TO));
        assert_eq!(client.totals().turns, before.turns + 1);
        assert_eq!(
            client.totals().summits,
            before.summits + u32::from(turn.summit)
        );
        if turn.summit {
            return;
        }
    }
    panic!("no summit");
}

#[test]
fn each_player_keeps_their_own_record() {
    let (env, client, alice) = setup();
    let bob = Address::generate(&env);

    let alice_summit = play_until_summit(&client, &alice, 1);
    assert_eq!(client.player(&alice).best, alice_summit.turns);
    assert_eq!(client.player(&bob).best, 0);
    assert_eq!(client.player(&bob).flags, 0);

    let bob_summit = play_until_summit(&client, &bob, 0);
    assert_eq!(client.player(&bob).best, bob_summit.turns);
    assert_eq!(client.player(&alice).best, alice_summit.turns);
    assert_eq!(client.player(&alice).flags, 1);
    assert_eq!(client.player(&bob).flags, 1);
    assert_eq!(client.totals().summits, 2);
}

#[test]
fn quetzals_only_on_safe_turns_and_counted() {
    let (_env, client, player) = setup();
    let mut count = 0;
    let mut saw_landslide = false;
    for _ in 0..MAX_PLAYS {
        let turn = client.play(&player, &2);
        saw_landslide |= turn.landslide;
        assert!(!(turn.quetzal && turn.landslide));
        count += u32::from(turn.quetzal);
        assert_eq!(turn.quetzals, count);
        assert_eq!(client.player(&player).quetzals, count);
    }
    assert!(saw_landslide && count > 0);
}

#[test]
fn leaderboard_orders_caps_and_updates_rows() {
    let (env, client, first) = setup();
    let mut players = std::vec![first.clone()];
    for _ in 1..12 {
        players.push(Address::generate(&env));
    }
    for (index, player) in players.iter().enumerate() {
        play_until_summit(&client, player, if index < 6 { 2 } else { 0 });
    }
    // Force a best-turns tie with different flag counts.
    for player in [&first, &players[1]] {
        for _ in 0..40 {
            if client.player(player).best == 2 {
                break;
            }
            play_until_summit(&client, player, 2);
        }
        assert_eq!(client.player(player).best, 2);
    }
    let other_flags = client.player(&players[1]).flags;
    for _ in 0..other_flags {
        if client.player(&first).flags > other_flags {
            break;
        }
        play_until_summit(&client, &first, 2);
    }
    assert!(client.player(&first).flags > other_flags);
    let rows = client.leaderboard();
    assert_eq!(rows.len(), 10);
    let mut expected: std::vec::Vec<_> = players
        .iter()
        .map(|p| {
            let stats = client.player(p);
            (
                stats.best,
                core::cmp::Reverse(stats.flags),
                core::cmp::Reverse(stats.quetzals),
            )
        })
        .collect();
    expected.sort();
    let actual: std::vec::Vec<_> = rows
        .iter()
        .map(|row| {
            let stats = client.player(&row.player);
            assert_eq!(
                (row.best, row.flags, row.quetzals, row.flag_style),
                (stats.best, stats.flags, stats.quetzals, stats.flag_style)
            );
            (
                row.best,
                core::cmp::Reverse(row.flags),
                core::cmp::Reverse(row.quetzals),
            )
        })
        .collect();
    assert_eq!(actual, expected[..10]);
    assert_eq!(rows.iter().filter(|row| row.player == first).count(), 1);
    for row in rows.iter() {
        assert_eq!(
            rows.iter()
                .filter(|other| other.player == row.player)
                .count(),
            1
        );
    }
}

#[test]
fn set_flag_requires_auth_and_updates_stats_and_leaderboard() {
    let (env, client, player) = setup();
    client.set_flag(&player, &3);
    assert_eq!(client.player(&player).flag_style, 3);
    assert!(client.leaderboard().is_empty());
    play_until_summit(&client, &player, 2);
    assert_eq!(client.leaderboard().get(0).unwrap().flag_style, 3);
    client.set_flag(&player, &5);
    assert_eq!(
        env.auths(),
        std::vec![(
            player.clone(),
            AuthorizedInvocation {
                function: AuthorizedFunction::Contract((
                    client.address.clone(),
                    symbol_short!("set_flag"),
                    (player.clone(), 5u32).into_val(&env)
                )),
                sub_invocations: std::vec![],
            }
        )]
    );
    let stats = client.player(&player);
    let rows = client.leaderboard();
    assert_eq!(stats.flag_style, 5);
    assert_eq!(rows.get(0).unwrap().flag_style, 5);
    assert_eq!(
        client.try_set_flag(&player, &6),
        Err(Ok(Error::InvalidFlag))
    );
    assert_eq!(client.player(&player), stats);
    assert_eq!(client.leaderboard(), rows);
}

#[test]
fn ranked_row_tracks_quetzals_between_summits() {
    let (_env, client, player) = setup();
    play_until_summit(&client, &player, 1);

    let mut found = false;
    for _ in 0..MAX_PLAYS {
        let turn = client.play(&player, &0);
        let row_quetzals = client
            .leaderboard()
            .iter()
            .find(|row| row.player == player)
            .map(|row| row.quetzals)
            .unwrap();
        assert_eq!(row_quetzals, client.player(&player).quetzals);
        if turn.quetzal && !turn.summit {
            found = true;
            break;
        }
    }
    assert!(found, "no quetzal between summits in {MAX_PLAYS} plays");
}
