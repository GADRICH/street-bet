"""The rival's banter. Every line is built from interchangeable parts, and no part repeats within a match."""
import random


class _Ctx(dict):
    def __missing__(self, key):
        return ""


OPEN = ["Chai!", "Oya now!", "Ehen!", "Wahala!", "Ah ah!", "Omo!", "Haba!", "Walahi!", "Gbam!", "Kai!", "Ahn ahn!",
        "Na wa o!", "Jesu!", "Sharp sharp!", "Mba!", "Ei!", "Oga!", "See me see trouble!", "E don happen!", "Abi you see that?", "Hian!"]
TAIL = ["No vex.", "Na so e be.", "Carry go.", "My guy.", "Just saying.", "No shaking.", "Wetin I go do?", "Na gist.", "Make we move.",
        "E go be.", "Na wa o.", "Respect.", "Lagos no dey carry last.", "Abeg.", "Na the street teach me.", "You hear?",
        "Na so we dey do am.", "Small money no be money.", "The table no dey lie.", "Make we continue."]

REACT = {
    "both": ["{user}, we both land {hidden}! Double correct.", "Two accurate guesses for one round, na so we sabi.", "Same number for both of us. Na twin brain.",
             "{hidden}! We both hit am clean.", "The number surprise itself, because we both catch am.", "Una see that one? Double hit for the table.",
             "We share the same juju today.", "Both of us correct. The house don shake."],
    "you": ["{user} hit {hidden} clean. I no fit lie.", "Your number land! Take your money.", "You correct sha, but the match never finish.",
            "That guess na gbosa. I wan clap for you.", "You too try. {hidden} was waiting for you.", "Ah! You see am before me.",
            "Your pick of {pick} don pay. Collect am.", "E be like say you get inside information."],
    "ai": ["I hit {hidden}! My algorithm sweet pass.", "The street is mine this round.", "Number come meet me for door, I just open am.",
           "I see {hidden} from far like NEPA bill.", "That one na pure instinct.", "My juju no gree fail me today.",
           "Money dey flow my side now.", "I no even sweat for that one."],
    "none": ["Neither of us correct. The number dey deceive us both.", "Nobody hit. {hidden} wicked well well.", "Number carry him leg run, nobody catch am.",
             "{hidden}! And neither of us see am.", "We both bet and we both lose.", "That number hide like person wey owe landlord.",
             "Zero for both of us, na the table chop the money.", "Number na ghost today."],
}
FOLLOW = {
    "both": ["Na who stake bigger go laugh pass.", "Nobody fit complain for this round.", "Make we celebrate small, then carry go.", "Great minds dey think alike.",
             "E be like say una dey together for this.", "Money dey flow both sides.", "I no expect that one, I swear.", "Even the number dey clap for us."],
    "you": ["I go find mine for next round.", "My pocket dey cry but I dey smile.", "Make I reset my brain small.", "Enjoy am before I come back.",
            "Na luck or na sense? Time go tell.", "I no go vex, na game.", "I go dey watch your next move.", "Wetin you chop this morning?"],
    "ai": ["Better luck next round, {user}.", "Na business, no be personal.", "Learn from am, my guy.", "Your {pick} dey look at {hidden} from far.",
           "Collect that loss with joy.", "I go still collect more.", "Sorry o, but not too sorry.", "Sabi na power."],
    "none": ["9ja life, sometimes nobody win.", "Make we try again, no dull.", "Even juju no fit see that one.", "Next round go better, I swear.",
             "The number wan tire us.", "Una see wahala?", "We go bounce back, my guy.", "Na so e be for table."],
}
FLAVOR = {
    "mama": {"both": ["Ah, na we two dey shine today.", "Guy Man and {user} for the win, no stress.", "Both of us chop. God is good."],
             "you": ["My money don thin small, but I no vex.", "You try, my guy. I go cool down.", "Na so e be. Guy Man go play am again, easy."],
             "ai": ["Small small, the money dey enter.", "I no dey greedy, but I go take am.", "See Guy Man dey win quietly."],
             "none": ["Both of us don lose, God go provide.", "No stress, my guy. Next round dey.", "No wahala, Guy Man no dey vex."]},
    "area": {"both": ["Area Boy and {user} dey rule the street!", "We hit am like danfo conductor collect change!", "Double up! Na vibes!"],
             "you": ["You hit me? I go hit you back double!", "Haba, you carry my money like agbero!", "Next round I no go send message, I go send trouble."],
             "ai": ["Na me be Area Boy! Make una clap!", "I dey enter this table like owambe!", "Pay me my money, I no get change."],
             "none": ["That number sabi run like okada for police!", "We miss am together, na solidarity!", "Number dey play hide and seek."]},
    "chairman": {"both": ["A rare alignment. Noted for the books.", "Two minds, one correct number. Fascinating.", "I respect that. Do not get used to it."],
                 "you": ["A tactical loss. I recalibrate.", "Noted. Your pattern interests me.", "Every empire lose one round."],
                 "ai": ["Calculated, as always.", "The scoreboard speaks for me.", "Business is business."],
                 "none": ["Variance. Nothing more.", "Statistically unremarkable.", "A draw of misfortune. Interesting."]},
}
EXTRA = {
    "allin": ["All-in? You get liver o!", "You put everything? Respect your bravery.", "All-in na two options: glory or village.", "Even Dangote no dey carry whole money enter one bet."],
    "big": ["That stake big pass your chest.", "You carry heavy money for table.", "Big stake, big blood pressure.", "Your hand no shake when you bet that one?"],
    "small": ["That stake small like pure water sachet.", "Why you dey bet like person wey dey fear NEPA bill?", "Small money, small joy.", "Bet small, sleep well, sha."],
    "shielded": ["Your shield save your skin, no be small thing.", "Shield catch you! You escape that one.", "That shield na life insurance.", "Shield dey work like umbrella for Lagos rain."],
    "juju": ["Your juju still dey work or e don expire?", "Even with juju, number still get mind.", "You cross out numbers like person wey get insider gist."],
    "near": ["You miss by just one number! Na so close.", "One number away! Na pain.", "Your guess knock for door, e no open.", "Almost! The number slip pass you by one."],
    "same": ["We pick the same number? Una dey copy me?", "Same number! Who dey copy who?", "Twin numbers, na coincidence?"],
    "cold": ["Na second miss for row. Your luck don travel?", "Two misses for row. Maybe change number.", "Your luck dey vacation.", "Cold streak! Warm am small."],
    "hot": ["You dey burn like pepper! Two hits for row.", "Hot hand! You wan finish me?"],
    "lead_me": ["You dey lead, but money no get friend.", "You don gather small money. No relax.", "Lead no be victory o."],
    "lead_ai": ["Scoreboard dey sweet for me.", "I dey front. Una dey follow.", "Money don choose me for this match."],
    "close": ["Our money close like twin. Tension!", "Na neck and neck. My heart dey go."],
    "final": ["Na last round, no dull!", "Final round, make we settle am.", "Last round! Everything dey table."],
    "bust_me": ["Your pocket don empty. E pain me too.", "You don go broke. Na so market be."],
    "bust_ai": ["My pocket don dry. You collect am.", "I don finish. Tomorrow go better."],
}
THINK = ["Make I think first... this one get as e be.", "Chai, this one hard small o. Abeg give me one minute.", "Hmm... I dey calculate am well well.",
         "No rush. My algorithm dey process.", "My juju dey tell me something right now...", "Lagos street sense go guide me on this one.",
         "I dey reason am like Dangote reason money.", "This one need small meditation.", "Make I check my pocket and my conscience.",
         "Wait, wait, my juju dey buffer.", "I dey consult the oracle for Computer Village.", "Make I count on my fingers.",
         "No rush, good things dey take time.", "This number don give me headache.", "I dey look the number inside my head.", "Hold on, {user}, I dey pick am."]
STAND = {
    "first": ["Make we begin. Wetin be your move, {user}?", "First round! Pick well, no dull.", "The table don open. Show me your number.", "Round one, no mercy.", "Na today we go see who get liver."],
    "ahead": ["I dey front o, but money no dey sleep.", "Scoreboard dey my side, {user}.", "Catch me if you fit.", "I dey lead, you better bet big.", "The money dey like me today."],
    "behind": ["You dey lead, {user}, but na only for now.", "I dey behind, so I go bet like say tomorrow no dey.", "Make I catch up sharp sharp.", "Your lead no go last.", "I dey hunt your money."],
    "even": ["Our money close like twin.", "We dey level, na who blink first.", "Na neck and neck, tension dey.", "Nobody dey ahead. Na pure war.", "This one na fair fight."],
    "final": ["Last round! Everything dey table.", "Final round, make we settle am.", "Na the last call, {user}. Bet well.", "This one go decide who go chop.", "No more rounds after this one."],
}
PERSONA = {
    "mama": ["Small small catch monkey.", "Make I no use my rent money play.", "I dey bet small, no be fear.", "Easy, my guy. No pressure.", "I still wan buy suya after this."],
    "area": ["Una dey fear? Na today I go show una!", "I dey come with full force.", "No dull, no fear, na only vibes.", "I carry my chest comot.", "The street dey watch."],
    "chairman": ["I don read the board.", "Money no dey sleep.", "Na strategy dey rule this table.", "I dey calculate, you dey guess.", "Pressure na my friend."],
}
STAKE = ["I dey put {stake} for the table.", "My bet na {stake}.", "I dey drop {stake}. Match am if you fit.", "{stake} dey my hand. I no dey shake.",
         "Na {stake} I dey carry this round.", "I dey stake {stake}, make we see.", "{stake} on the line. Wetin you go do?", "I put {stake}, no be small money."]
EVENT = {
    "jackpot": ["Na Jackpot Round! Hits go pay extra.", "Jackpot don land, make we shine!", "Extra payout this round, no sleep!", "Jackpot Round! Big money dey flow."],
    "owambe": ["Owambe time! Everybody collect small something for the party.", "Party don start, free money for each of us!", "Owambe! Chop and drink, free money for una."],
    "nepa": ["NEPA don take light, you no go see my stake!", "Light don go! My stake dey dark this round.", "NEPA strike again, my bet na secret."],
}
GIST = {
    "tease": ["Na so? Make we see who dey laugh last.", "Mock me small more, my pocket go speak.", "You dey tease government? Sit down.", "Laugh now, cry later. Na rule.", "Your mouth dey run pass your money.", "You dey look for trouble?"],
    "beg": ["Beg? For table? Money no get mama.", "I fit pity you, but the number no go.", "Beg the number, no beg me.", "Sorry o. The table no dey take sympathy.", "Beg well! Maybe the number go hear you.", "Make God judge, but I dey bet same way."],
    "boast": ["Big talk! Show me for the next round.", "Na who get liver dey talk. Make we see.", "You dey boast like person wey don win jackpot.", "Boast no pay bill. Bet dey pay bill.", "Your mouth strong. Your wallet fit follow?", "E dey sweet me when person dey form."],
    "respect": ["Respect dey go both ways, my guy.", "Na gentleman game be this. Thank you.", "I appreciate. Now make I collect your money.", "Respect accepted. Business continues.", "You get manners. I go still bet well.", "Na so we do am for the street. Respect."],
}
GIST_FLAVOR = {
    "mama": {"tease": ["You dey tease Guy Man? I dey cool, no stress.", "Hmm, you go chop your words."], "beg": ["Ehen, Guy Man go pity you small.", "Beg well, I dey listen."],
             "boast": ["Boast dey tire. Calm down small.", "Guy Man don see plenty big boys."], "respect": ["God bless you, my guy.", "See good manners!"]},
    "area": {"tease": ["You wan fight me? Na vibes only!", "Ahn ahn, na me you dey tease?"], "beg": ["Beg? Area Boy no dey hear that language!", "Ha, na so you dey beg?"],
             "boast": ["Come let me show you who be boss!", "You dey form big man for my street?"], "respect": ["Na you be my guy!", "Respect! Make we toast."]},
    "chairman": {"tease": ["Noted. Emotions are not a strategy.", "Amusing. Continue."], "beg": ["Sentiment is expensive here.", "I do not negotiate with luck."],
                 "boast": ["Confidence without capital is noise.", "Let the scoreboard answer you."], "respect": ["A civilised exchange. Thank you.", "Respect noted and filed."]},
}


def fresh(pool, used):
    left = [x for x in pool if x not in used] or pool
    pick = random.choice(left)
    used.append(pick)
    return pick


def _say(parts, ctx):
    return " ".join(p for p in parts if p).format_map(_Ctx(ctx))


def outcome(kind, opp, used, ctx, flags):
    parts = [fresh(OPEN, used) if random.random() < 0.8 else "", fresh(REACT[kind], used),
             fresh(FLAVOR[opp][kind] if random.random() < 0.35 else FOLLOW[kind], used)]
    keys = [k for k in flags if k in EXTRA]
    if keys and random.random() < 0.55:
        parts.append(fresh(EXTRA[random.choice(keys)], used))
    if random.random() < 0.45:
        parts.append(fresh(TAIL, used))
    return _say(parts, ctx)


def intro(opp, rnd, rounds, chips, ai_chips, stake, event, ctx, used):
    key = "first" if rnd == 1 else "final" if rnd == rounds else "ahead" if ai_chips > chips else "behind" if ai_chips < chips else "even"
    parts = [fresh(OPEN, used) if random.random() < 0.6 else "", fresh(STAND[key], used)]
    if random.random() < 0.5:
        parts.append(fresh(PERSONA[opp], used))
    if event:
        parts.append(fresh(EVENT[event], used))
    if event != "nepa":
        parts.append(fresh(STAKE, used))
    return _say(parts, {**ctx, "stake": f"₦{stake:,}"})


def think(used, ctx):
    return _say([fresh(OPEN, used) if random.random() < 0.5 else "", fresh(THINK, used)], ctx)


def gist(kind, opp, used, ctx):
    pool = GIST_FLAVOR[opp][kind] if random.random() < 0.4 else GIST[kind]
    return _say([fresh(OPEN, used) if random.random() < 0.6 else "", fresh(pool, used),
                 fresh(TAIL, used) if random.random() < 0.4 else ""], ctx)
