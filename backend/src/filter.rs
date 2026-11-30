//! NAMES AND WORDS FILTERED (2026-11-30 — docs/NEXT_coop.md §3: ready for strangers; CrazyGames' players are young): a
//! player's name, a session's name and what's typed in chat are read for the words a public game can't show. A name
//! that has one is REPLACED ("Ranger 4821" — the game shows what the server answers); in chat the word is starred out.
//!
//! How it reads: lower-cased, the look-alikes undone (0 → o, 1 → i, 3 → e, 4 → a, 5 → s, 7 → t, @ → a, $ → s, ! → i),
//! a letter run three or more long cut to one ("fuuuuck"), then
//! - `ANYWHERE`: roots that are no part of an innocent word — found even run together or spaced out with dots,
//!   dashes and underscores ("f.u.c.k", "xXfuckXx");
//! - `WORDS`: short ones that ARE parts of innocent words ("ass" in "class", "rape" in "grape", the town of
//!   Scunthorpe) — only when they stand as a word of their own.
//! It is a net for the plain cases, not a judge: REPORT (the pause menu's ONLINE) is for the rest.

/// Found anywhere in a word, however it's run together. (Not here, though they'd seem to belong: "fuk" — Fukuoka,
/// Fukuda; "nazi" — Nazim, Nazir; "pedo" — torpedo; "rapist" — therapist; "twat" — saltwater; "wank" — Wankhede,
/// swank; "randi" — Brandi: those stand in `WORDS`.)
const ANYWHERE: &[&str] = &[
    "fuck", "phuck", "shit", "bitch", "biatch", "nigger", "nigga", "faggot", "fagot", "whore", "slut", "bastard", "asshole", "arsehole", "dickhead", "motherf",
    "pussy", "blowjob", "handjob", "cumshot", "jerkoff", "retard", "molest", "porn", "hentai", "hitler", "killyourself",
    "madarchod", "maderchod", "behenchod", "bhenchod", "benchod", "bhosdi", "bhosad", "chutiya", "chutiye", "chootiya",
];

/// Only as a word of their own.
const WORDS: &[&str] = &[
    "ass", "arse", "cunt", "cock", "dick", "cum", "fag", "fuk", "fuker", "fuking", "sex", "sexy", "rape", "rapist", "tits", "boob", "boobs", "penis", "vagina", "anal", "anus", "kys",
    "nazi", "nazis", "pedo", "paedo", "twat", "wank", "wanker", "gaand", "gaandu", "gandu", "chut", "randi", "lavde", "lawde", "harami",
];

/// Innocent runs that hold a root — taken out of a word before it's read: "shita" (Yamashita, Takeshita, shiitake).
const INNOCENT: &[&str] = &["shita"];

/// Is `c` a letter as the filter reads it — or a look-alike of one?
fn plain(c: char) -> Option<char> {
    Some(match c.to_ascii_lowercase() {
        '0' => 'o',
        '1' | '!' | '|' => 'i',
        '3' => 'e',
        '4' | '@' => 'a',
        '5' | '$' => 's',
        '7' | '+' => 't',
        c if c.is_ascii_alphabetic() => c,
        // (accented Latin letters folded to their base: "fück")
        'à'..='å' => 'a',
        'è'..='ë' => 'e',
        'ì'..='ï' => 'i',
        'ò'..='ö' => 'o',
        'ù'..='ü' => 'u',
        _ => return None,
    })
}

/// A word as the filter reads it: its look-alikes undone, a letter run three or more long cut to one.
fn read(word: &str) -> String {
    let mut out = String::new();
    let mut run = 0;
    for c in word.chars().filter_map(plain) {
        if out.ends_with(c) {
            run += 1;
            if run >= 2 {
                while out.ends_with(c) {
                    out.pop();
                }
            }
        } else {
            run = 0;
        }
        out.push(c);
    }
    out
}

/// A word (as `read` gives it) that can't be shown.
fn bad_word(w: &str) -> bool {
    // (a doubled letter read as one too: "fuuck" → "fuck", "shiit" → "shit")
    let mut single = String::new();
    for c in w.chars() {
        if !single.ends_with(c) {
            single.push(c);
        }
    }
    // (the innocent runs taken out of both readings: "shiitake" is "shitake" read single)
    let strip = |x: &str| INNOCENT.iter().fold(x.to_string(), |x, ok| x.replace(ok, " "));
    let (w, single) = (strip(w), strip(&single));
    WORDS.iter().any(|b| *b == w || *b == single) || ANYWHERE.iter().any(|b| w.contains(b) || single.contains(b))
}

/// The text cut into words and what stands between them: (is a word, the piece). A `!` or `+` at a word's end is
/// punctuation, not a letter ("what!", "c++").
fn pieces(s: &str) -> Vec<(bool, &str)> {
    fn push<'a>(piece: &'a str, word: bool, out: &mut Vec<(bool, &'a str)>) {
        if piece.is_empty() {
            return;
        }
        let core = if word { piece.trim_end_matches(['!', '+']) } else { "" };
        if !core.is_empty() {
            out.push((true, core));
        }
        if core.len() < piece.len() {
            out.push((false, &piece[core.len()..]));
        }
    }
    let mut out = vec![];
    let mut at = 0;
    let mut word = false;
    for (i, c) in s.char_indices() {
        let w = plain(c).is_some();
        if w != word {
            push(&s[at..i], word, &mut out);
            at = i;
            word = w;
        }
    }
    push(&s[at..], word, &mut out);
    out
}

/// The words as read — letters standing apart one by one joined into the word they spell ("f u c k", "k.y.s").
fn words(s: &str) -> Vec<String> {
    let mut out: Vec<String> = vec![];
    let mut spelling = false;
    for (is_word, piece) in pieces(s) {
        if !is_word {
            continue;
        }
        let w = read(piece);
        if w.is_empty() {
            continue;
        }
        let one = w.chars().count() == 1;
        if one && spelling {
            out.last_mut().expect("a word").push_str(&w);
        } else {
            out.push(w);
        }
        spelling = one;
    }
    out
}

/// Does the text hold a word that can't be shown?
pub fn bad(s: &str) -> bool {
    words(s).iter().any(|w| bad_word(&read(w)))
}

/// What's typed in chat, its bad words starred out (the rest as it was).
pub fn mask(s: &str) -> String {
    if !bad(s) {
        return s.to_string();
    }
    let mut out = String::with_capacity(s.len());
    let mut hit = false;
    for (is_word, piece) in pieces(s) {
        if is_word && bad_word(&read(piece)) {
            out.push_str("***");
            hit = true;
        } else {
            out.push_str(piece);
        }
    }
    // (spelt out letter by letter across the words: nothing of it shown)
    if hit { out } else { "***".into() }
}

/// A name for a player whose own can't be shown: "Ranger 4821".
pub fn fallback_name() -> String {
    format!("Ranger {}", 1000 + rand::random::<u32>() % 9000)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_plain_cases_are_caught() {
        for s in ["fuck", "FUCK", "f.u.c.k", "f u c k", "fuuuuck", "fuuck", "xXfuckXx", "sh1t", "$hit", "b!tch", "n1gg3r", "a55", "ASS", "you ass", "k y s", "kys", "Hitler88", "fück", "madarchod", "big dick energy", "p0rn", "shiit", "k.y.s", "fuk u", "you are a nazi", "s h i t", "FUCK!"] {
            assert!(bad(s), "{s:?} should be caught");
        }
    }

    #[test]
    fn innocent_names_pass() {
        for s in ["Asha", "Ravi ✓", "Driver 42", "class of 99", "Hassan", "grape soda", "Scunthorpe", "cockpit crew", "Dickens", "assassin", "pass the salt", "Essex", "wish it were", "Mississippi", "bass player", "Kumar", "night rider", "skyline", "shiitake", "button", "the count", "analog", "Ranger 4821", "I am 12", "push it", "A B C D",
            "Yamashita", "Takeshita", "Fukuoka", "Nazim", "torpedo run", "therapist", "saltwater", "Wankhede", "Brandi", "MC Ravi", "c++ coder", "P11", "Extra 0", "what!", "go go go!!!"] {
            assert!(!bad(s), "{s:?} should pass");
        }
    }

    #[test]
    fn chat_is_starred() {
        assert_eq!(mask("on my way — 5 min"), "on my way — 5 min");
        assert_eq!(mask("you ass, wait"), "you ***, wait");
        assert_eq!(mask("what the FUCK!"), "what the ***!");
        assert_eq!(mask("f u c k"), "***");
        assert!(fallback_name().starts_with("Ranger "));
        assert!(!bad(&fallback_name()));
    }
}
