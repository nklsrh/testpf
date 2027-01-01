// ---- Fitness gifts (SCFitnessGift in the game; Tools/support/fitness_gift.py makes them) -------------------
// A link posted in Discord, https://www.supercricket3.com/fit?g=<id>, opens the game, which calls claimFitnessGift
// with the id. This decides whether the claim stands; the refill itself is save data, so the client applies it on ok.
//
// The gifts live in Title Internal Data, which clients cannot read:
//   fitness_gifts = {"gifts": [{"id": "fit-1223-a7k", "made": "<ISO>", "until": "<ISO>", "stopped": false,
//                              "label": "THANKS FOR SHARING", "line": "You brought a friend. Enjoy!"}]}
// label and line are the words the game shows with the refill, both optional: the link never carries them, so nobody can
// put their own words on a gift.
//
// Gifts cannot be stockpiled: only the newest live gift can be claimed (fitness_gift.py also stops the others when it
// makes one), each player claims a gift once, and at most one gift every FITNESS_GIFT_GAP_HOURS whichever gift it was.
// Claimed ids and the last claim's time are kept in the player's internal data, so a reinstall or a second phone
// cannot claim again.
//
// args: {giftId, fitness, max, peek}. peek answers as a claim would, with until, but claims nothing: the client asks
// it when the link arrives, so it knows when to drop a gift it cannot claim yet.

var FITNESS_GIFTS_KEY = "fitness_gifts";
var FITNESS_CLAIMED_KEY = "fitness_gifts_claimed";
var FITNESS_GIFT_GAP_HOURS = 20;
var FITNESS_GIFT_ID = /^[A-Za-z0-9_-]{1,40}$/;

// The gift a claim may name: the live one made last, or null.
function newestFitnessGift(gifts, now) {
    var newest = null;
    for (var i = 0; i < gifts.length; i++) {
        var g = gifts[i];
        if (!g || g.stopped || !(Date.parse(g.until) > now)) continue;
        if (!newest || Date.parse(g.made) > Date.parse(newest.made)) newest = g;
    }
    return newest;
}

handlers.claimFitnessGift = function (args) {
    args = args || {};
    var giftId = String(args.giftId || "").trim();
    if (!FITNESS_GIFT_ID.test(giftId)) return { ok: false, reason: "unknown" };

    var gifts = [];
    var titleData = server.GetTitleInternalData({ Keys: [FITNESS_GIFTS_KEY] }).Data || {};
    try { gifts = (JSON.parse(titleData[FITNESS_GIFTS_KEY] || "{}").gifts) || []; } catch (e) { gifts = []; }
    var now = Date.now();
    var gift = null;
    for (var i = 0; i < gifts.length; i++) if (gifts[i] && gifts[i].id === giftId) gift = gifts[i];
    if (!gift) return { ok: false, reason: "unknown" };

    // Ended, stopped, or replaced by a newer gift: all read "this gift has ended" to the player.
    var newest = newestFitnessGift(gifts, now);
    if (!newest || newest.id !== giftId) return { ok: false, reason: "expired", until: gift.until };

    var stats = server.GetPlayerStatistics({ PlayFabId: currentPlayerId, StatisticNames: [SUSPECT_STAT] }).Statistics || [];
    for (var s = 0; s < stats.length; s++) {
        if (stats[s].StatisticName === SUSPECT_STAT && stats[s].Value > 0) return { ok: false, reason: "not_allowed" };
    }

    var record = readInternal(FITNESS_CLAIMED_KEY);
    // The first version kept a bare array of ids.
    if (Object.prototype.toString.call(record) === "[object Array]") record = { ids: record };
    record = record || {};
    var ids = record.ids || [];
    if (ids.indexOf(giftId) >= 0) return { ok: false, reason: "claimed", until: gift.until };
    var last = Date.parse(record.last || "");
    if (last > 0 && now - last < FITNESS_GIFT_GAP_HOURS * 3600000) {
        return { ok: false, reason: "too_soon", until: gift.until, next: new Date(last + FITNESS_GIFT_GAP_HOURS * 3600000).toISOString() };
    }

    if (args.peek) return { ok: true, peek: true, giftId: giftId, until: gift.until };

    ids.push(giftId);
    writeInternal(FITNESS_CLAIMED_KEY, { ids: ids.slice(-50), last: new Date(now).toISOString() });
    // fitness and max are what the client reported before the refill: analytics only, never trusted for anything.
    server.WritePlayerEvent({
        PlayFabId: currentPlayerId,
        EventName: "fitness_gift_claimed",
        Body: { giftId: giftId, fitness: Number(args.fitness) || 0, max: Number(args.max) || 0 }
    });
    return { ok: true, giftId: giftId, until: gift.until, label: String(gift.label || ""), line: String(gift.line || "") };
};
