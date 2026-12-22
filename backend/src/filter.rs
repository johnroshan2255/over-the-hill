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
    // (2026-12-22 — the plurals and the common runs that slipped through)
    "asses", "cunts", "cocks", "dicks", "cums", "cumming", "fags", "fukin", "fck", "fcking", "fcuk", "stfu", "gtfo", "rapists", "raped", "tit", "penises", "vaginas",
    "pedos", "paedos", "pedophile", "paedophile", "twats", "wankers", "wanking", "jackass", "dumbass", "fatass", "dumbasses", "jackasses", "cocksucker", "cocksuckers",
    "lauda", "lavda", "lawda", "loda", "lodu", "jhant", "jhaant", "randwa", "chutmarike", "gaandfat",
];

/// Innocent runs that hold a root — taken out of a word before it's read: "shita" (Yamashita, Takeshita, shiitake).
const INNOCENT: &[&str] = &["shita"];

/// Is `c` a letter as the filter reads it — or a look-alike of one?
fn plain(c: char) -> Option<char> {
    // (lower case first — "FÜCK" too)
    Some(match c.to_lowercase().next().unwrap_or(c) {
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
        // (the full-width letters; the Cyrillic and Greek ones that look Latin)
        'ａ'..='ｚ' => (b'a' + (c.to_lowercase().next().unwrap_or(c) as u32 - 'ａ' as u32) as u8) as char,
        'а' | 'α' => 'a',
        'с' => 'c',
        'е' | 'ё' | 'ε' => 'e',
        'і' | 'ї' | 'ι' => 'i',
        'к' | 'κ' => 'k',
        'о' | 'ο' => 'o',
        'р' | 'ρ' => 'p',
        'ѕ' => 's',
        'т' | 'τ' => 't',
        'υ' => 'u',
        'х' | 'χ' => 'x',
        'у' => 'y',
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

/// The characters nobody sees (zero-width spaces and joiners, soft hyphens, direction marks) taken out: "f<nothing>uck".
fn seen(s: &str) -> String {
    s.chars().filter(|c| !matches!(c, '\u{ad}' | '\u{34f}' | '\u{61c}' | '\u{180e}' | '\u{200b}'..='\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2060}'..='\u{2064}' | '\u{2066}'..='\u{206f}' | '\u{feff}')).collect()
}

/// Does the text hold a word that can't be shown?
pub fn bad(s: &str) -> bool {
    let s = &seen(s);
    words(s).iter().any(|w| bad_word(&read(w)))
}

/// What's typed in chat, its bad words starred out (the rest as it was).
pub fn mask(s: &str) -> String {
    if !bad(s) {
        return s.to_string();
    }
    let s = &seen(s);
    let all = pieces(s);
    let one = |k: usize| all[k].0 && read(all[k].1).chars().count() == 1;
    let mut out = String::with_capacity(s.len());
    let mut hit = false;
    let mut i = 0;
    while i < all.len() {
        // (letters standing apart, one by one: the word they spell starred whole — "you ass, f u c k" too)
        if one(i) {
            let (mut end, mut spelt, mut k) = (i, read(all[i].1), i + 1);
            while k < all.len() && (!all[k].0 || one(k)) {
                if all[k].0 {
                    spelt.push_str(&read(all[k].1));
                    end = k;
                }
                k += 1;
            }
            let is_bad = bad_word(&read(&spelt));
            for (_, piece) in &all[i..=end] {
                if !is_bad {
                    out.push_str(piece);
                }
            }
            if is_bad {
                out.push_str("***");
                hit = true;
            }
            i = end + 1;
            continue;
        }
        let (is_word, piece) = all[i];
        if is_word && bad_word(&read(piece)) {
            out.push_str("***");
            hit = true;
        } else {
            out.push_str(piece);
        }
        i += 1;
    }
    // (bad some other way: nothing of it shown)
    if hit { out } else { "***".into() }
}

/// What's typed in chat, any LINK in it starred out (2026-12-03 — typed chat among strangers: nobody is sent off
/// somewhere from the game): a word with "://", one starting "www.", or a name.ending in a known top-level domain
/// ("discord.gg/abc", "free-skins.com"). A full stop between words ("ok.see you") is no link: its end isn't one.
pub fn unlink(s: &str) -> String {
    const TLD: &[&str] = &[
        "com", "net", "org", "io", "gg", "xyz", "ru", "in", "co", "me", "ly", "link", "app", "tv", "info", "biz", "us", "uk", "de", "site", "online",
        "top", "club", "shop", "store", "live", "fun", "pro", "dev", "cc", "to", "su", "tk", "ml", "ga", "cf", "gq", "pw", "ws", "be", "it", "fr", "es", "nl",
        "ai", "game", "games", "lol", "win", "bet", "vip", "cn", "jp", "kr", "br", "id", "ph", "pk", "bd", "eu", "ca", "au",
    ];
    let link = |w: &str| -> bool {
        let l = w.to_lowercase();
        if l.contains("://") || l.starts_with("www.") {
            return true;
        }
        // (the host: up to the first '/', its trailing punctuation off)
        let host = l.split('/').next().unwrap_or("").trim_end_matches(|c: char| !c.is_alphanumeric());
        let mut parts = host.rsplitn(2, '.');
        let (Some(end), Some(name)) = (parts.next(), parts.next()) else { return false };
        !name.is_empty() && name.chars().last().is_some_and(|c| c.is_alphanumeric()) && TLD.contains(&end)
    };
    if !s.split_whitespace().any(link) {
        return s.to_string();
    }
    // (rebuilt word by word, the spacing kept)
    let mut out = String::with_capacity(s.len());
    let mut word = String::new();
    let flush = |w: &mut String, out: &mut String| {
        if !w.is_empty() {
            out.push_str(if link(w) { "***" } else { w });
            w.clear();
        }
    };
    for c in s.chars() {
        if c.is_whitespace() {
            flush(&mut word, &mut out);
            out.push(c);
        } else {
            word.push(c);
        }
    }
    flush(&mut word, &mut out);
    out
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
        // (2026-12-22: spelt out beside another; the plurals; unseen characters; capitals with accents; look-alikes)
        assert_eq!(mask("you ass, f u c k off"), "you ***, *** off");
        assert_eq!(mask("hey f.u.c.k you"), "hey *** you");
        assert_eq!(mask("bunch of dicks and wankers"), "bunch of *** and ***");
        assert_eq!(mask("stfu jackass"), "*** ***");
        assert_eq!(mask("f\u{200b}uck this"), "*** this");
        assert_eq!(mask("FÜCK"), "***");
        assert_eq!(mask("ｆｕｃｋ, ѕhіt"), "***, ***");
        for ok in ["I am at A 1", "u r gr8", "title", "titan up here", "the lodge, 5 km", "привет, как дела", "नमस्ते", "a b c d", "cocktail", "class pass", "that rock is badly placed"] {
            assert_eq!(mask(ok), ok);
        }
        assert!(fallback_name().starts_with("Ranger "));
        // (links starred out; full stops between words, numbers and times kept)
        assert_eq!(unlink("join discord.gg/abc now"), "join *** now");
        assert_eq!(unlink("free skins at www.skins4u.net!"), "free skins at ***");
        assert_eq!(unlink("see https://x.y/z ok"), "see *** ok");
        assert_eq!(unlink("FREE-SKINS.COM"), "***");
        assert_eq!(unlink("ok.see you at 5.30, v2.0 is out"), "ok.see you at 5.30, v2.0 is out");
        assert_eq!(unlink("wait.  i'm   here"), "wait.  i'm   here");
        assert_eq!(unlink("lol."), "lol.");
        assert!(!bad(&fallback_name()));
    }
}
