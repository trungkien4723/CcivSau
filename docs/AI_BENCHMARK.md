# AI benchmark and completion gates

## Unciv design notes for civilization-specific planning

The useful pattern in Unciv is data-driven strategic bias combined with shared
automation. Civilization data can declare a preferred victory type, and a
personality can independently tune economic stats, military investment,
aggression in war, willingness to declare war, commerce, diplomacy, loyalty,
and expansion. Those are separate levers: preferring military production does
not automatically mean declaring wars or using units well. Unique abilities
are also represented as structured data that shared systems can inspect.
Policy-branch priorities combine personality and victory preferences.

CcivSau currently has a similar first layer: per-civilization and per-leader
victory priors, live yields/progress, and generic inspection of declared
unique units, districts, buildings, improvements, great-person points, and
structured civilization modifiers. The unique-unit path also considers
unlock distance, era, resource constraints, mobility, combat role, and
production cost. Resource-gated uniques can trigger a generic Builder/resource
commitment. This is shared logic rather than a Mongolia/Keshig special case.

The gap is execution and evidence. CcivSau still compresses many distinct
unique effects into broad victory scores and does not yet have a complete
personality model separating force investment, declaration appetite,
operational aggression, trade, and expansion. Recent Domination traces also
show that a naval-heavy roster can satisfy a generic military quota while
lacking the land units needed to capture inland cities; those quotas are now
being changed to count operational land combat units. Treat this as a
candidate correction until rotated-seed outcomes improve.

References: [Unciv civilization and personality data format](https://github.com/yairm210/Unciv/blob/master/docs/Modders/Mod-file-structure/2-Civilization-related-JSON-files.md)
and [Unciv shared city construction automation](https://github.com/yairm210/Unciv/blob/master/core/src/com/unciv/logic/automation/city/ConstructionAutomation.kt).

### Provisional: count land force separately from total military (2026-12-11)

On rotated Prince seed **334455** (Mongolia, Aztec, Macedon, Zulu), the prior
candidate reached turn 250 with only two secondary-city captures and no
Capital captures. A new candidate now counts land combat units, rather than
all military units, for field-force minimums, wartime/domination production
targets, and the minimum force required before committing a Trader. Naval,
Scout, and Support units cannot satisfy those land-force quotas.

The replay still reached turn **250** without a winner and recorded exactly
two secondary-city captures (Macedon→Aztec on turn 125, Mongolia→Aztec on turn
230), with no Capital captures. At the final snapshot Macedon still had five
Quadriremes but only two Hypaspists and one Bombard; Mongolia had two Keshigs,
one Trebuchet, and one Spearman. Mean empire size was **6 cities**, mean net
Gold **2.85**, and unit-action coverage **96.5%** (3,489/3,615). This quota fix
did not improve the measured capture outcome on this seed. It narrows the
diagnosis: composition selection and quota counting alone do not ensure that
cities complete the needed production or that campaign forces reach targets.
Keep this correction provisional and investigate production starvation,
unit survival/reinforcement, and campaign pathing before judging it useful.

The next source-level check found that the land-force chooser itself still
admitted naval units, so a coastal city could fill a land quota with another
Quadrireme. Restricted that chooser to land combat units while keeping the
separate sea-gap planner responsible for naval units. The same-seed replay
again ended without a winner and captured the same two secondary cities; at
turn 250 Macedon had five Quadriremes, two Hypaspists, and one Bombard. This
adds a Bombard to its surviving force but does not improve the campaign result.
The trace shows its Hypaspists and Bombard reached within three tiles of
Ulundi, but the Capital remained at 175 HP; force composition is no longer the
only bottleneck. The candidate needs work on siege damage, sustaining a siege,
and replacing units lost before city capture.

A no-trace Prince replay of seed **334455** through turn **250** supplied the
full diplomacy and ownership record. It captured four secondary cities, all
through attacks on Macedon or Mongolia; no original Capital changed hands and
no one won. The Aztec reached 11 cities (3 foreign), while Macedonia fell to 3
cities and Mongolia held 7 after losing Merv. There were eight war starts and
five completed wars by turn 250. Peace acceptance was not the sole failure:
Macedonia paid **118 Gold** to Zulu after losing ground, while the Aztec took
**166 Gold** from Zulu after capturing a city. Repeated 100-turn runs with the
same seed and roster produced identical city, war, army, and unit-action
summaries; adding the campaign-trace flag also produced the same 100-turn
summary. Domination reliability remains unproven beyond the successful seed
112233.

On independent seed **445566** with the roster order rotated to Zulu, Macedon,
Mongolia, Aztec, the current candidate had no winner at turn 250. Mongolia
captured Zulu's Capital Ulundi at turn 231 but lost it at 243, then retook it at
255 and 271. It captured Aztec's Capital Tenochtitlan at turn 264 and eliminated
Aztec; by turn 300 Mongolia held **17 cities**, including **10 foreign-origin**
cities, with **2 Keshigs, 12 Horsemen, and 11 Trebuchets**. Its Domination
progress was 75, but Macedon's Capital remained, so there was still no winner.
Zulu recaptured Ulundi twice before Mongolia held it again. The game then
started a new Mongolia–Macedon war at turn 298. This is evidence that the
shared UU/resource and army planner can support a strong Mongolian campaign in
another roster order; it also shows capital recapture and the final required
capital remain unresolved. Extending to turn **350** still produced no winner:
Mongolia held Ulundi and Tenochtitlan and had 18 cities, while Macedon remained
alive with its Capital and 9 cities. Mongolia captured one Macedonian
secondary city, Cassandreia, at turn 316, then accepted Macedonia's **200 Gold**
peace offer at turn 334 despite still needing Pella. It started another war
against Zulu at 346 instead of immediately renewing the Macedonian campaign.
This exposes a concrete peace-decision flaw: a stale-front exception and a
flat compensation threshold let money interrupt an otherwise strong
Domination run before its final Capital objective.

The candidate now treats any opponent that still owns a required original
Capital as an active strategic target even when the AI has no units nearby.
The peace-compensation floor scales to half the remaining Capital's value, and
the stale-war exception no longer bypasses that target. A badly outmatched AI
can still accept peace. Re-run seed 445566 through turn 350 to measure whether
this preserves the final-capital campaign; the rule remains provisional until
it is verified on other seeds too.

The first replay of that candidate also ended turn **350** without a winner,
but its campaign diverged early: Macedonia eliminated Mongolia by turn 208,
so the specific turn-334 Mongolian peace offer from the previous run never
occurred. Macedonia ended at 20 cities (13 foreign) with Domination progress
75, holding Karakorum and Ulundi, while Aztec survived with one city and its
Capital. The Macedon–Aztec war was still active; Macedonia had captured five
Aztec secondary cities but not Tenochtitlan. This run does not directly verify
the changed rejection of peace for a required Capital. It does show the AI can
conquer two Capitals and eliminate a rival while still failing to finish the
last surviving Capital by turn 350.

The earlier known winning seed **112233** was then rerun with the current
candidate through turn **250** (Aztec, Mongolia, Zulu, Macedon; Domination-only).
It did **not** reproduce the turn-178 win: Mongolia held 12 cities and two
foreign Capitals (Pella and Ulundi), reaching 75 Domination progress, but the
Aztec Capital remained at turn 250. Mongolia's army ended with **12 Trebuchets,
6 Horsemen, and 1 Keshig**; it had captured Macedon's Capital on turn 205 and
Zulu's on turn 209, then captured two more secondary cities late. The match
recorded six city ownership changes, 4,728/4,784 unit actions, and no repeated
no-op orders. This is a failed regression replay, not evidence that the
peace-decision change caused the failure: several AI planner changes are
present together and the game path diverged. It does expose a likely campaign
composition problem: the AI accumulated many siege units while leaving the
last required Capital untaken. Do not treat the earlier single-seed win as
stable Domination capability.

### Candidate: account for queued land-force roles (2026-12-11)

The unit-composition chooser previously measured siege, ranged, and city-capture
shares only from fielded units. Since each city's production plan runs before
those units finish, several cities could respond to the same apparent siege
shortage and independently queue siege units. The chooser now includes each
city's current land-combat production commitment in its role shares and
capturer quota.

Replaying seed **112233** with all other candidate changes held constant
produced a Domination victory for Mongolia at turn **247**, compared with no
winner by turn 250 immediately before this change. Mongolia captured Ulundi at
149, Pella at 182, and the final Capital Tenochtitlan at 247. Its final army
had **9 Trebuchets, 2 Keshigs, 2 Horsemen, 5 Men-at-Arms, and 1 Bombard**,
versus 12 Trebuchets and 1 Keshig in the failed replay. It held 14 cities,
including 8 foreign-origin cities. There were 4,569/4,581 useful unit actions
and no repeated no-op orders. This paired replay is encouraging evidence that
accounting for production commitments improves this campaign, but it is one
seed and the victory was late; verify the composition and win on independent
seeds before accepting the change as broadly reliable.

An independent replay on rotated seed **334455** (Mongolia, Aztec, Macedon,
Zulu) also ended at turn 250 without a winner. It recorded five city captures,
including Macedon taking Zulu's original Capital Ulundi at turn 234, but no
Capital was captured by Mongolia; Mongolia remained at 7 cities with no
foreign cities and one Keshig. The Aztec held 10 cities and two secondary
cities; Macedon held 8 cities, including Ulundi, and had 50 Domination
progress. No one captured a second required Capital. Unit actions were
4,268/4,298 with no repeated no-op orders. This confirms that the queued-role
change does not by itself solve Domination across roster orders. Inspect the
campaign target and path traces next; do not yet generalize the seed-112233 win
to other civilizations or maps.

The requested campaign trace on the same seed explains this failure more
specifically. Aztec declared war on Mongolia at turn **172**; by turn 174 the
Aztec had 24 units against Mongolia's 8. Mongolia did reach within one tile of
Aztec's secondary city Cholula, but over the next 20 turns its city-capturing
units were lost or separated: by turn 199 the nearest Mongolian capturer was
9 tiles from Cholula, and by turn 214 Mongolia had only two military units
and no surviving capturer. The capital Tenochtitlan remained at 200 HP. Across
the match, Mongolia logged 217 city-assault decisions, 19 siege-ring decisions,
5 capital strikes, 52 rally path failures, and 107 turns with no eligible
rally unit. Its war with Aztec ended at turn 227 and Aztec took Merv at turn
226. This points to force survival and rally-path reliability under a stronger
counterattack, rather than just the production role ratio, as the next
Domination bottleneck.

### Provisional: raise peaceful force investment under a stronger rival

The same seed showed why goal preference must remain separate from willingness
to declare war: Aztec had 24 land combat units against Mongolia's 8 when the
war opened, and Mongolia's peaceful target was exactly one unit per city plus
one. Added a shared strength-gap response that raises a Domination AI's
peacetime land-force target when a met rival's field strength substantially
exceeds its own. It does not change declaration or front-readiness checks.

On seed **334455**, this candidate changed Mongolia's war with Aztec from a
defensive war declared by Aztec at turn 172 to a prepared offensive declared by
Mongolia at turn 177. Mongolia captured Cholula at 195, Tlatelolco at 215, and
Tenochtitlan at 226; it ended turn 250 with 10 cities, 3 foreign-origin
cities, **2 Keshigs, 6 Bombards, and 2 Trebuchets**. No one won: Macedonia held
Zulu's Capital Ulundi, while Mongolia had not captured another required
Capital. Across the match, unit actions were 4,707/4,761. Mean net Gold fell
from **8.05** in the prior queued-role candidate to **3.82**, and mean
Technologies fell from **21.25** to **19.00**. This is evidence of a stronger
Mongolian campaign with a visible economy/research cost, not a net victory
improvement yet. Extend the campaign and compare the full Domination finish
before retaining the force target broadly.

The same strength-responsive candidate continued to turn **300**. Mongolia
captured Macedon's Capital Pella at turn **280**, bringing its Domination
progress to **75** and its empire to 15 cities (8 foreign-origin). It had
captured Aztec's Capital earlier at 226. Mongolia declared a new war against
Macedon at turn 265 and against Zulu at 290; Macedonia still held Zulu's
Capital Ulundi at turn 300, so no victory had occurred. The final reported
force included 5 Bombards, 5 Field Cannons, 2 Musketmen, 1 Cuirassier, and 1
Keshig. This is sustained multi-capital progress, but it leaves both the final
Capital campaign and the earlier force/economy tradeoff unresolved.

The first turn-350 replay exposed a target-selection flaw: Mongolia owned
Tenochtitlan and Pella but reopened war with Aztec at turn 332 while Macedonia
still held Ulundi. A shared Domination rule now filters new offensive
declarations to civilizations that currently own one of the remaining
required original Capitals, and evaluates those owners first. This keeps the
victory condition itself as the campaign target rather than opening wars
against already-conquered Capitals' original owners.

On the same seed and roster, this candidate won Domination at turn **306**.
After capturing Tenochtitlan at 226 and Pella at 280, Mongolia kept its active
Macedonian front and captured Ulundi at 306. It did not reopen war with Aztec
or declare against Zulu. The war-start history contains Mongolia–Aztec at 177
and Mongolia–Macedon at 265; the latter supplied the final required Capital.
Mongolia finished with **100 Domination progress**, 17 cities (10
foreign-origin), and the match recorded 6,351/6,469 useful unit actions with
no repeated no-op orders. This pairs with the turn-247 Mongolia win on seed
112233 and supports the combined queued-composition, threat-responsive force,
and required-Capital targeting changes. It remains a narrow result: both wins
are Mongolia in Domination-only four-civ matches. Rotate the roster and test
other victory paths before generalizing to the whole AI.

The reordered independent seed **445566** did not produce a win by turn 350.
Mongolia lost its Capital Karakorum to Zulu at turn **178** and ended with one
city and no foreign cities. It declared on Aztec at turn 109 with only four
land units (2 Warriors, 2 Archers; estimated strength 95 vs. Aztec's 28), then
declared on Zulu at turn 111 with that same four-unit army while Zulu had only
one Slinger (estimated strength 20). Macedonia attacked Mongolia at turn 137,
and Zulu attacked at 166. Mongolia never captured a city. The ratio-based
readiness check allowed a tiny force to start two offensive wars because both
opponents looked weak in isolation; the later multi-front response overwhelmed
it. The next candidate raises the absolute Domination campaign force floor as
well as retaining the strength-ratio and staging checks.

### Provisional: honor each civilization's strongest preferred victory (2026-12-11)

The goal scorer previously added small, independent civilization and leader
biases to its live yield scores. A ten-seed Prince/Standard paired run compared
that control with a **+3 score prior** for the strongest declared combined
civilization/leader preference. The prior affects goal selection but does not
lock it: the AI may change goals when live conditions create a meaningful
score lead.

Across 60 majors, goal distribution changed from **33 Science / 18 Culture /
9 Domination** to **15 Science / 15 Culture / 25 Domination / 5 Religion**.
No victory occurred by turn 100 in either setup. Candidate means versus control
were **4.05 vs. 4.08 cities**, **10.10 vs. 10.58 Technologies**, **9.07 vs.
9.48 Civics**, **7.08 vs. 6.36 net Gold**, and **3.20 vs. 3.07 population-2+
cities**. Majors with positive Gold were **59/60 vs. 58/60**; those with at
least three population-2+ cities were **42/60 vs. 40/60**. Useful unit actions
were **11,727/11,799 (99.39%)** versus **11,393/11,472 (99.31%)**. The
candidate declared **12 wars** and had no city ownership changes by turn 100;
the control declared one war and had one ownership change. Thus the preference
prior substantially diversifies plans and improves Gold/population metrics,
while slightly slowing research and civic progress. The extra early wars had
not yet converted to captures at this horizon.

A paired follow-up on seed **23456** continued to turn **180**. The control
made no declarations and captured no cities. The candidate's Rome declared
five wars, maintained an active campaign, and captured Kongo's original Capital
Mbanza-Kongo on turn **172**. Rome held **8 cities / 1 foreign Capital** and
had **33 Domination progress** at turn 180, compared with no foreign cities and
17 Domination progress in the control. No one won. Candidate/control empire
means were **6.17/6.50 cities**, **16.33/19.33 Technologies**,
**14.00/16.17 Civics**, and **7.25/−2.78 net Gold**; all six candidate majors
had positive net Gold, versus two in control. The capture is promising paired
evidence that nation preferences can initiate and sustain a campaign, but it
is one seed, comes with slower research, and does not prove a Domination win.
Keep the prior provisional and test longer campaigns and additional rosters.

The same candidate run reached turn **240** in **25.8 minutes**. Rome now held
**11 cities**, including **4 foreign cities** and **2 foreign original
Capitals** (Kongo's Mbanza-Kongo and Sweden's Stockholm); it had **50
Domination progress** and a new war against Spain was still active. Spain's
and Sumeria's selected plans were Science; Sweden and Kongo retained Culture,
while Mapuche had pivoted from Domination to Culture. No civilization won.
This extends the earlier single-capital result into a sustained campaign and
demonstrates goal pivots, but it also shows the current system is not yet
reliably converting national preferences into a competitive win: one AI
captured four cities while the others remained far behind in victory progress.
The long-run latency is material, so future campaign comparisons should
prioritize targeted rosters and turn-level diagnostic traces rather than
repeating broad 240-turn pools without a specific hypothesis.

### Provisional: require persistent evidence before small goal pivots (2026-12-11)

The earlier run showed Spain alternating between Religion and Science at
60-turn intervals. Small strategic score leads now need to persist across two
30-turn reviews before changing goals; a large lead of five points can still
trigger an immediate pivot, preserving responses to strong live evidence such
as a real war or substantial victory progress. The same Prince/Standard seed
**23456** was replayed through turn **180**. Spain changed from Religion to
Science at turn **91** and did not switch back by turn 180; the prior build
changed to Science at turn 61 and back to Religion at turn 121. Rome's war
declarations occurred on the same turns in both runs (61, 61, 89, 127, 150).
In the new run Rome captured Kongo's Mbata on turn **170** and original Capital
Mbanza-Kongo on turn **178**; the prior run captured only Mbanza-Kongo on turn
172. Mean Technologies/Civics were **16.67/13.67** versus **16.33/14.00**;
mean net Gold was **6.38** versus **7.25**, and positive-Gold majors were
**5/6** versus **6/6**. Unit action coverage stayed above **99.9%** in both.
This is promising evidence that the commitment rule reduces goal churn without
delaying the tested military campaign, but one deterministic roster is not
enough to establish a general benefit. Two more paired 100-turn replays kept
all city, research, economy, war, and unit-action metrics identical to the
prior build on each seed. On seed **12345**, Indonesia remained on Religion
instead of switching to Science at turn 91; on seed **34567**, Byzantium
remained on Religion instead of switching to Culture at turn 91. No match had
a winner. This supports the narrow conclusion that the change suppresses
single-review goal pivots without changing short-run empire development in
these seeds; overall victory strength remains unproven and needs more campaign
results.

The empire-wide Unique Unit queue cleanup was also moved out of the per-city
production planner and now runs once before each civilization's production
loop. The same seed **23456** through turn **100** retained identical city,
research, economy, war, settlement, and unit-action results (all **1,141/1,141**
unit actions, no winner). Its measured runtime was **121.7s**, versus **95.0s**
on the preceding run with the same strategic change; run-to-run variance means
this does **not** establish a wall-clock speedup. The code now performs this
global queue scan once per civilization turn rather than once for each city
that reaches the ordinary production planner. Keep it as a redundant-work
reduction, but require controlled repeated timing before claiming a measured
performance gain.

## Provisional: advance Culture plans beyond the Theater Square (2026-12-10)

Culture goal selection previously placed `Social Media` ahead of `Humanism`.
Because `civicRoute()` treats any reachable prerequisite route as viable, this
could make a Medieval AI plan toward a distant tourism civic while delaying
the Civic that unlocks Art and Archaeological Museums. The Culture civic route
now targets Humanism first, then other Great Work and tourism milestones. The
shared Culture production planner also gets to reprioritize its selected
Theater Square city when that city already has a queue; it preserves an active
Settler while the empire is below its desired city count and preserves a
Builder at the front of the queue.

At turn **180** on the paired Prince/Online, seed **606060**, four-civ Culture-
only profile (Brazil, France, Greece, Kongo), the old civic order left France,
Greece, and Kongo targeting `Social Media`. With the revised order, France
targeted `Opera and Ballet`, while Greece and Kongo targeted `Humanism`; Brazil
kept its `Nationalism` route for its unique unit. The two runs had identical
reported empire metrics: **25 cities**, mean **17.5 Technologies**, **16.75
Civics**, **−2.33 net Gold**, **2,304/2,304** eligible unit actions, and no
winner. No Museums were completed by turn 180. This proves the Civic target
correction, not a Culture victory improvement.

To isolate the building-queue commitment, replayed seed **987654** through
turn **120** with the same roster and rules, comparing the current planner to
`no-culture-theater-priority` (which disables that production commitment but
keeps the revised Civic route). The planner run ended with **21 vs. 20
cities**, mean Technologies **12.75 vs. 13.00**, Civics **11.25 vs. 10.75**,
net Gold **2.33 vs. 3.85**, and **3 vs. 4** majors with positive net Gold.
Unit actions were **1,057/1,058** for the planner and **1,045/1,045** for the
control, with no repeated no-op orders in either run. There was no winner in
either run.
At turn 120, Brazil's tourism and Great Works were **8/turn and 2** vs.
**4/turn and 1**; France and Greece each had **8 tourism/turn and 2 Great
Works** with the planner, vs. zero tourism and zero works in the control;
Kongo had not yet produced tourism or Great Works in either run. The candidate
therefore created a measurable early Culture-output gain in three of four
civs, with a modest city-count gain, but lower Gold and one fewer positive-Gold
major. This is one paired seed, changed some downstream AI choices, and
produced no Museums or victory. Keep the commitment provisional and expand the
paired sample before accepting it as a net AI improvement.

### Culture milestone follow-up: turn 210 (2026-12-11)

Continued the same Culture-only seed **987654** and fixed Brazil/France/Greece/
Kongo roster with the first-Museum milestone, protected-queue filtering, and
benchmark target telemetry enabled. At turn **210**, France and Greece each had
**2 completed Museums**; Brazil and Kongo had none. They had respectively
**36** and **25 Tourism/turn**, with **6** and **7 Great Works**. Brazil and
Kongo had not yet completed Humanism; their active Civic was still on that
unlock. Culture progress was **8%** for Brazil, **5%** France, and **3%** each
for Greece and Kongo. No one won. The empire reached **34 cities** (8.5 mean),
20.25 mean Technologies and 22.25 mean Civics; unit control remained
**3,082/3,109** useful actions with no repeated no-op orders.

This extended match shows Museum completion after the delayed Humanism unlock,
and some tourism pressure turning into foreign tourists; it is not a controlled
comparison of the new milestone ordering, and it does not show a Culture win.
The recorded targets now include city and building IDs, so the next paired
replays can check whether unique replacement buildings and blocked queue states
are handled as intended. The Culture victory gate remains open.

### Unique Theater buildings and Flight route screen (2026-12-11)

On a Culture-only Prince/Online game, seed **424242**, with Māori, America,
France, and Brazil, the shared planner selected Māori's `Marae` replacement and
America's `Art Museum` rather than silently treating replacement buildings as
missing. At turn **180**, Māori had a Marae in Hamilton at **139.7/150**
Production; America had one Museum, **42 Tourism/turn**, and **8 Great Works**.
America was researching Education on the route to Radio. No civilization won.

After changing the Culture Technology order to pursue Flight before Computers
once Radio is complete, the same seed reached turn **210** with **32 cities**
and no winner. America had **5 Museums**, **58 Tourism/turn**, **10 Great
Works**, **11 visiting tourists**, and **26% Culture progress**; France had 1
Museum and **18 Tourism/turn**. Māori's planner still targeted Marae, with the
current target in Napier. America was still researching Mass Production toward
Radio, so this run did not reach the decision where Flight can displace
Computers. The Tourism target reorder remains unverified in a live tech
transition; the roster also provides no evidence yet that Māori's Marae
Tourism from features has started. The benchmark now counts Marae and Film
Studio through their declared `replaces` metadata when reporting Theater
building milestones.

A second matched screen used seed **606060**, the same four-civ roster, and
turn 120. Culture planning produced **8 tourism/turn and 2 Great Works** for
Brazil, while the control produced none; the other three civs produced no
tourism or Great Works in either run. The candidate had **21 vs. 22 cities**,
mean **13.25 Technologies** in both, **11.00 vs. 10.75 Civics**, **3.22 vs.
2.97 net Gold**, and **3 vs. 3** positive-Gold majors. Useful unit actions
were **1,109/1,162 vs. 1,122/1,175**, with no repeated no-ops; neither run
produced a winner or a Museum. Thus the Culture output gain repeated in a
second seed, but only Brazil benefited by this horizon and the city/action
metrics were mixed. The AI still needs a reliable route from Humanism through
Museum construction and Tourism pressure before the Culture victory gate can
pass.

## AI–AI negotiated peace during a Domination campaign (2026-12-10)

Found and removed an unconditional AI `makePeace` path: after 24 war turns an
AI without the Domination goal ended its war directly, without a peace offer
or acceptance. This could terminate a Domination rival's campaign even when
the Domination AI still wanted the opponent's capital. AI–AI wars now continue
through the normal peace table; either side may offer, but the other AI must
evaluate and accept the terms.

On the paired Prince/Online seed **112236** replay with Mongolia, Korea,
Sweden, and Khmer, Mongolia declared war on Korea on turn **121** and captured
one Korean city. The previous build silently ended the war on turn **146** at
war turn 25, during Korea's AI action; telemetry showed no accepted peace
offer. With the fix, war remained active through turn **150**. In the extended
replay Korea accepted Mongolia's peace offer on turn **171**, after 50 war
turns. Mongolia still held one Korean city, had not captured Korea's original
capital, and no civilization won by turn **180**. This verifies the hidden
forced-peace bug is removed on this seed and negotiated peace remains possible;
it does not pass the Domination victory gate. The reproducible benchmark now
also records war-state transitions by AI phase when `war-rally-diagnostics`
is enabled, so future campaign ends can be distinguished from accepted deals,
elimination, and City-State war synchronization.

## Victory-goal Great Person affinity trial (2026-12-10)

The goal scorer now includes Great Person point types from a civilization's
unique Districts and Buildings as an early signal: Scientist points favor
Science, Writer/Artist/Musician points favor Culture, Prophet points favor
Religion, General points favor Domination, and Merchant points favor
Diplomatic Victory. This uses declared unique infrastructure data, not
civilization-name checks. At this first stage it did not yet model
leader-specific victory profiles; live yields, military state, and victory
progress continued to affect the goal scores.

Paired 10-seed, 6-major + 6-city-state, Prince, turn-1/turn-30 snapshots
changed the selected goals from 53 Science / 6 Domination / 1 Culture to
50 Science / 7 Domination / 2 Culture / 1 Religion. The three goal changes
were Sweden to Culture, Khmer to Religion, and Mongolia to Domination. None of
the AIs changed goals between turn 1 and turn 30. This is a small improvement
in recognizing unique infrastructure, not evidence of victory competence;
actual victory outcomes and leader-specific profiles remain open.

The next iteration added an explicit soft victory profile for every one of the
50 civilization identities and all 25 alternate leaders. Profiles are
approximate strategy priors inferred from the implemented ability and unique
kit descriptions; they are not copied Civ VI AI flavor values. The selected
leader's prior is added to its civilization's prior, while live yields,
military position, research progress, and unique-unit signals remain active.
On the same 10 seeds, the turn-1 selection became 31 Science / 18 Culture /
8 Domination / 3 Religion, and turn 30 remained 31 / 18 / 8 / 3 with no
mid-game goal switches. Compared with the previous 50 / 7 / 2 / 1 trial, this
shows broader strategy selection and stable commitment. It does not prove
leaders execute their goal well or win; victory-rate and goal-execution
benchmarks remain required.

## Scope

“Comparable to Civ VI” means reliable, purposeful play across economic, research, unit, combat, and diplomacy systems. It does not mean reproducing Firaxis's private implementation. Difficulty bonuses are not counted as strategic skill.

## Reproducible benchmark profiles

1. **Standard empire:** Prince, Standard speed, 6 major civilizations + 6 city-states, 10 fixed seeds, 100 turns.
2. **Crowded map:** Prince, 4 major civilizations + 4 city-states, 50x30 map, 10 fixed seeds, 70 turns.
3. **Military stress:** Prince, 4 major civilizations, no city-states, 10 fixed seeds, 100 turns; record discovered camps, wars, unit losses, and city captures.

Use the same seeds and settings before and after each AI change. Never infer completion from one seed. Ignore dead/eliminated civilizations only for per-survivor averages; report eliminations separately.

## Completion gates

All gates must pass on the full profile set, with no serious regression in another gate:

- **Expansion:** Standard empire average at least 5 founded cities per major civilization by turn 100; at least 80% of surviving majors have 4 or more. In the crowded profile, at least 80% of settlers with a legal reachable site either found a city or make measurable path progress within 12 own turns.
- **Research:** By turn 100, median among surviving majors is at least 10 technologies and 9 civics; at least 80% reach 8 technologies and 7 civics. No civilization may leave its active research/civic with zero progress for 5 consecutive turns when positive yields are available.
- **Economy:** At least 80% of surviving majors have positive net gold and at least 3 cities with population 2+ by turn 100. No repeated commitment pattern may leave several cities building redundant Holy Sites, Settlers, or military units while their empire-wide need is already met.
- **Unit control:** In the military profile, at least 90% of non-defending, non-sleeping AI units that have a legal useful action take one; no unit may repeat the same failed order for 3 consecutive turns. Settlers and traders must not be lost to a path target known to be unreachable.
- **Military:** In the military profile, at least 75% of discovered barbarian camps within 8 tiles of a major's city are cleared or actively approached within 15 turns. When an AI declares war with at least 1.25x the opponent's field strength, it must make objective progress (damage/occupation/capture) within 10 turns or reassess and seek peace.
- **Diplomacy and rules:** 100% of generated/accepted deals pass the game's own legality checks; no undeclared-war border entry, treaty-duration violation, or immediate peace/war loop. AI must make at least one sensible trade/open-border evaluation when a legal partner and useful offer exist in the diplomacy profile.
- **Stability:** No crashes or invalid state in the profiles; benchmark runtime may not regress more than 25% against the same machine's recorded baseline without a documented quality tradeoff.

The thresholds are project acceptance targets, not claims about Civ VI's hidden internal AI. Before calling the AI complete, compare actual in-game Civ VI matches under the same map, speed, and difficulty where practical, and report those results separately from CcivSau self-play.

An all-Domination match is a **war-system stress test**, not a civilization power ranking: every major competes for the same single victory, so a non-winner in one seed is not evidence that its civilization-specific AI is weak. Judge each civilization from per-civ outcomes across multiple seeds and rotated opponent rosters, including victory rate, capital captures, campaign progress, and Unique Unit deployment. Do not require every civilization to win the same match or infer a nation-wide weakness from one unfavorable start.

The T70 crowded-map Settler metric is deliberately conditional: it counts only settlers that already have a legal target with a path at the start of a 12-turn window. A window passes when that Settler moves, founds any city, or shortens its route. Settlers without a saved valid target are not included, so a high conditional rate alone cannot pass the crowded-map gate; target-acquisition coverage must also be reported. The benchmark initially counted a Settler founding a city and disappearing as stalled. That counting bug has been fixed; the earlier 0/3 result for seed 23456 is superseded by the corrected 2/2 result.

### Full Standard profile rerun (2026-12-07)

Re-ran the current code at Prince, 6 majors + 6 city-states, Standard map, 100 turns, with expansion traces on seeds 12345, 23456, 34567, 45678, 56789, 67890, 78901, 89012, 90123, and 10123. All 60 majors survived and all simulations reached turn 100. Results: mean cities **4.42** and median **4**; **45/60 (75%)** majors had at least four cities. Technology median was **11** and **55/60** had at least eight technologies. Civic median was **7** and **55/60** had at least seven civics. Positive net Gold was **56/60 (93.3%)**, while only **43/60 (71.7%)** had at least three population-2+ cities. The Standard-profile Settler path diagnostic was **152/157 (96.8%)** progressing windows; none of the Settlers were captured or killed. Average city count rose from **2.72 at turn 70** to **3.78 at turn 90** and **4.33 at turn 100**, showing that late founding is the main measured expansion bottleneck. Average runtime was 186 seconds per seed.

This full profile passes the technology and positive-Gold checks but fails the city-count average, four-city share, Civic median, and three-population-2+ city share. It does not meet the separate crowded-map path gate, which still needs its own 10-seed run. Against the older saved 10-seed file on the same seeds, mean city count was unchanged (4.42), city share at four or more improved 41/60→45/60, and positive Gold changed 58/60→56/60; Civic median changed 7.5→7.0. Treat these as paired observations of the two saved runs, not proof that a specific code change caused each difference.

### End-to-end victory smoke check (2026-12-07)

Ran a full AI-vs-AI game at Prince on seed 24680 with two major civilizations, no city-states, and the default turn limit. Persia won a Religion victory on turn 301. Both civilizations founded nine cities; Rome finished with 42 technologies and 36 civics, while Persia finished with 34 technologies and 27 civics. This proves the current build can produce a winner through ordinary self-play, but it is one seed and one match, not evidence of reliable or Civ VI-equivalent victory planning. The 10-seed economy, research, expansion, military and diplomacy gates above remain open. The separate staged city-assault fixture is a tactical diagnostic and is not counted as a natural conquest win.

### Smaller pre-Settler military floor trial

The production decision previously required a threat-flagged empire to meet a field-force floor of `cities + 1` (up to four) before queuing Settlers. A trial lowered that prerequisite to two units in 1–2-city empires and three from 3 cities onward, leaving the later military target unchanged. On paired Standard seeds 12345, 34567, and 56789, mean cities changed **4.55→4.67**, mean Civics **8.17→8.00**, and majors with three population-2+ cities stayed **13/18**. The diagnostic camp rate was **21/36 (58.3%)→26/44 (59.1%)**; the candidate had one captured Settler in seed 12345, while the saved reference had none. This is a small, mixed result.

On the paired three-seed military screen (34567, 67890, 10123), the candidate recorded **21/27 camps (77.8%)** and **2,459/2,462 useful actions (99.9%)**, versus **22/28 (78.6%)** and **2,648/2,648** for the adjacent-only reference; all three eligible wars showed objective progress or peace reassessment. An additional paired Standard seed 23456 changed cities **3.83→4.00**, but three population-2+ cities **3/6→2/6**, Civic output was unchanged, and camp response changed **4/6→3/5**. Together with the Settler capture in seed 12345, these mixed results do not justify the increased risk. **Rejected:** restored the prior threat-based force floor; no full 10-seed rerun is warranted for this candidate. Continue investigating earlier expansion through safer production/site planning.

An empire-level Theater Square priority was tested next, targeting one Theater Square when Civics lagged Technologies by at least two and two for Culture-goal AIs. On the paired Standard seeds 12345, 34567, and 56789, city mean was unchanged at **4.55**, Civic mean shifted **8.17→8.05**, positive Gold mean **5.41→4.98**, and the number with three population-2+ cities stayed **13/18**. Camp diagnostics were **21/36→26/43**; the candidate produced one captured Settler in seed 12345. **Rejected:** no civic or expansion gain compensated for lower Gold and the capture. The priority has been restored to its previous value.

An additional policy scoring adjustment raised Culture weight when the Civic tree was at least two completions behind Technology and below nine completed Civics. Paired Standard seeds 12345, 34567, and 56789 showed city mean **4.55→4.55**, Civic mean **8.17→8.05**, positive Gold **17/18→16/18**, and mean Gold **5.41→4.98**. Policy choices shifted in a few empires but the culture-producing Meritocracy card remained absent. **Rejected:** restore the original policy weights. Add completed-Civic and unlocked-policy diagnostics before choosing another Civic-path change.

## Current measured baseline (before passing these gates)

> **Economy metric correction (2026-12-05):** Previous benchmark outputs labeled `netGold` subtracted city/building and unit maintenance twice. `civYields().goldIncome` is already net of both costs. All previously recorded netGold values, positive-net-Gold counts, and conclusions based on them are invalid and must be superseded by reruns. City, research, civic, camp, war, and runtime observations are not affected by this calculation error. The benchmark now reports gross Gold plus each maintenance category for diagnosis.

- One Prince 6-major + 6-city-state seed, 100 turns: all six majors alive; 21 major-owned cities total (3.5 average); technology counts 4–11 (mean 6.8); civic counts 6–9 (mean 7.5).
- Two Prince 4-major + 4-city-state seeds, 50x30, 70 turns: each had 17 total cities including city-states; major-owned city counts averaged 3.25. Technology counts varied from 2–8, civic counts from 3–7.

These runs are too few to pass or fail the multi-seed gates. They show the main current gaps: uneven research/civic pacing, low population, and inconsistent expansion.

### Corrected current-code Standard 10-seed audit (2026-12-05)

Re-ran the Standard profile after the Settler target-reservation and blocked-route recovery changes: Prince, Standard speed, 6 majors + 6 city-states, 100 turns, seeds 12345, 23456, 34567, 45678, 56789, 67890, 78901, 89012, 90123, and 10123. The earlier contaminated run is discarded; this clean run wrote one complete result per seed.

- The 60 majors averaged **4.38 cities**; **43/60 (71.7%)** had at least four, below both expansion thresholds. Per-seed city means were 3.83, 3.33, 4.83, 4.00, 4.67, 3.83, 5.00, 4.67, 4.50, and 5.17.
- Technology median was **11**; **57/60** majors reached at least 8, passing the research gates.
- Civic median was **8**; **53/60** reached at least 7. The median gate of 9 fails.
- Net Gold was positive for **55/60 (91.7%)**, passing that economy gate. Only **43/60 (71.7%)** had three population-2+ cities, below the 80% target.
- The standard-profile Settler tracker had reachable-site coverage for **158/164** observed Settler windows; **154/158** eligible windows progressed. This does not explain all expansion shortfall: some Settlers were still moving or could not reach any legal site at turn 100.
- The standard-profile camp tracker measured **64/100 (64%)** successful 15-turn camp responses. This is a diagnostic, not the required 10-seed military profile; the prior five-seed military sample's 14/17 (82%) result still needs a 10-seed rerun.
- Runtime was **149–351 seconds** per seed (mean **216 seconds**). The slowest seed is 10123. Natural wars, action quality for all units, zero-progress research/civic streaks, and diplomacy deal legality/quality are not validated by this profile.

### Rejected Settler-commitment trial

To test whether the low city count came from producing too few Settlers at 2–3 owned cities, temporarily changed the target from one commitment per 1.5 missing cities to one per 1.25, keeping the cap at four. Paired Standard runs on seeds 12345, 23456, and 34567 changed average cities by -0.16, +0.17, and 0.00 respectively; the three-seed mean remained **4.00**. Civic, technology, population-2+ city count, and Settler route-progress results were unchanged; seed 12345 net Gold fell from 7.02 to 6.47. The change was reverted because it did not improve expansion reliably.

Follow-up trial raised the cap to five and targeted one Settler per missing city. It produced the same paired outcomes as the 1.25 ratio trial: the three-seed mean stayed at **4.00 cities** (baseline 4.00), with no change in technologies, civics, population-2+ cities, or route progress. This also was reverted. More Settler commitments did not address the measured expansion gap.

## Latest iteration

Aligned the Settler founding ceiling with the production planner's city target (6 cities in early eras, scaling to 10), after the benchmark exposed an earlier mismatch that stopped some Settlers at 4 cities. Re-running the same two crowded-map seeds at turn 70 changed the results from an average of 3.25 to 3.375 major-owned cities: seed 23456 was unchanged; seed 34567 gained one city for Rome.

Then reduced the domination-plan score for a small starting-army advantage. On the same Standard 6+6, Prince, seed 12345, 100-turn profile, domination plans fell from 5/6 to 2/6, average technologies rose from 6.8 to 10.2, and major-owned cities rose from 21 (3.50 average) to 22 (3.67 average). Average civics remained 7.5; all six majors survived and there were no wars. This is a promising paired-seed result for research and strategy diversity, but expansion and civic gates still fail, and a single seed is not enough to establish a reliable gain.

After the same strategic change, crowded-map seed 23456 at turn 70 averaged 3.0 cities and 7.25 technologies (previous paired run: 3.25 cities and 3.25 technologies); seed 34567 averaged 3.25 cities and 7.75 technologies (previous paired run: 3.50 cities and 6.0 technologies). A 100-turn continuation of seed 34567 reached 4.75 cities, 12.25 technologies, and 7.75 civics on average. Three of four majors had positive net gold, and no wars occurred. Reducing the peacetime military target for domination AIs then lowered Rome from 10 to 7 military units in this same 100-turn seed and improved its net gold from -15.7 to -7.3 without changing city, technology, or civic averages. Research improved consistently in these paired runs, while early expansion regressed slightly and civics/economy remain below the gates. Do not declare the AI complete from these samples.

## Current multi-seed measurements

Five crowded Prince seeds (23456–67890), 4 majors + 4 city-states, 50x30, turn 70, before the latest Settler path-search change:

- Major-owned cities per major averaged **3.10**; the five seed means were 3.25, 3.75, 3.25, 2.75, and 2.50.
- Technologies averaged **6.95** per major; civics averaged **4.30**.
- Seed 23456 still had a Settler with no reachable founding target. These runs do not establish the T70 path-progress threshold because unit movement was not yet recorded in 12-turn windows.

Five Standard Prince seeds (12345–56789), 6 majors + 6 city-states, turn 100, before the latest Settler path-search change:

- Major-owned cities averaged **4.30**; individual seed means were 3.67, 3.83, 4.83, 4.50, and 4.67. This misses the 5-city gate.
- Technologies averaged **11.33**; the per-seed means were 10.17, 11.33, 11.67, 12.17, and 11.33. This passes the technology median target for this partial sample.
- Civics averaged **7.17** (per-seed means 7.33, 6.67, 7.83, 6.67, and 7.33), below the 9-civic median target. Only 21 of 30 majors reached 7 civics, below the 80% gate.
- Wars occurred in only one seed (two majors at war at turn 100). War objectives, camp response, and legal deal rates are not yet instrumented, so the military/diplomacy gates remain unverified.

The benchmark CLI was fixed to accept the default-map form `... <turns> <difficulty>`; a malformed earlier Standard invocation parsed the difficulty as map width and ended at turn 0. Those invalid results are discarded. The Settler fix retains its chosen founding target between turns and searches all legal candidates in batches only when the current target is unavailable, instead of rescanning every turn. The target-persistence patch passes TypeScript and the production build; acceptance remains open.

The paired Standard seed 12345 finished with the target-caching change: founded cities stayed at 3.67 average, technologies changed from 10.17 to 10.00, civics stayed at 7.33, and runtime changed from 138.1s to 141.2s (+2.2%). This is within the runtime gate, but it did not improve gameplay output.

Crowded seed 23456 (4+4, 50x30) exposed a topology-specific block: one Rome Settler sits on a narrow coast with 276 legal founding sites globally but no reachable site. Nearby closed foreign borders are absent; after Shipbuilding opens coastal embarkation, its reachable land still has no valid founding site. A post-run diagnostic that temporarily grants Cartography access finds a legal target at 32,11. At turn 100, Rome had 3 cities, 5 technologies, and Shipbuilding progress 190/200; without the Cartography goal it reached 4 cities, 13 technologies, and 10 civics at turn 130, while the other three majors averaged 7 cities each. An initial run that immediately forced Cartography after Shipbuilding left Rome at only 8 technologies and still 4 cities at turn 130, so that policy failed the research regression check. A threshold-10 experiment reduced the drop to 11 technologies but still founded no city and took 281.6s versus a 221.5s same-seed baseline (+27.1%), failing the runtime gate. Raising the threshold to 12, capping candidate path checks at 256, and backing off 20 turns after a failed scan produced 12 technologies for Rome (13 without this goal), 4 cities, and 10 civics at turn 130; the four-major averages were 6.25 cities, 14.25 technologies, and 9.5 civics. Runtime was 211.2s versus 221.5s baseline (-4.7%), within the runtime gate, but the Settler still had not founded the ocean-reachable city. At turn 180 this iteration still had Rome at 4 cities and 15 technologies, with Cartography at 97/720 progress; it had not settled target 32,11. The run took 661.0s, but no same-seed turn-180 baseline exists, so this runtime cannot yet be classified as a regression. The navigation response remains unproven and the expansion gate fails.

First military-stress seed 45678 (4 majors, no city-states, 50x30, turn 100): 5 barbarian camps remained globally, none within 8 tiles of any major city; no wars, captures, or active war objectives occurred. Four-major averages were 4.75 cities, 11.5 technologies, and 7.5 civics. One resource deal remained active. This seed cannot validate the nearby-camp response or war-progress gates because neither situation was triggered; more seeds are required.

Seed 56789 on the same military-stress profile provides a paired force-priority check. Before the new minimum-force rule, the four majors averaged 4.0 cities, 9.75 technologies, and 6.75 civics; Rome had no military units while one nearby camp was present. After the rule (build a small defensive force before more Settlers, plus one extra when a camp threat is known), the same seed averaged 4.5 cities, 10.75 technologies, and 7.0 civics. Rome reached 6 cities and 3 military units, with 3 camps within 8 tiles and 2 military units within 3 tiles; Mali remained at 0 field units with 3 Archers queued. Runtime rose from 56.1s to 67.3s (+20.0%), within the 25% ceiling. The paired result is promising but not sufficient: the expansion result may be seed variance, Mali's queued force is not fielded yet, and there were no wars or captures.

Seed 45678 paired on the same profile: after the minimum-force rule, the city average increased 4.75→5.00, technologies shifted 11.5→11.0, and civics stayed 7.5. All four majors had 2+ field units. Runtime was 56.6s versus 65.9s before (-14.1%). With 15-turn camp tracking, 4 camp-windows were eligible and 3 showed clearing or approach (75%); Rome's 1/1 and Maya's 2/3 passed that seed's camp threshold. No war/capture occurred. This seed now exercises and passes the camp response threshold, but the military profile's multi-seed war behavior is still unverified.

### Monument priority experiment (reverted)

Tested a production rule that forced a Monument into each established population-2+ city without one while the empire had fewer than 9 civics. The three current-code Standard Prince 6+6 runs (seeds 12345, 23456, 34567) averaged 3.95 cities, 11.00 technologies, and 7.17 civics per major at turn 100. Same-seed comparison on 12345 was 3.67 / 10.00 / 7.33 before the rule and 3.67 / 10.50 / 7.50 with it; seed 23456 was 3.83 / 11.33 / 6.67 before and 4.00 / 11.17 / 6.33 with it. Other AI changes also differ across some recorded baselines, so these do not isolate the rule cleanly. There was no consistent civic improvement, so the forced production rule has been removed. Existing general Monument valuation remains. The standard-profile expansion and civic gates remain unmet.

An additional seed 45678, also with the experimental queue, finished at 4.17 cities, 12.17 technologies, and 6.67 civics per major, versus the earlier recorded 4.50 / 12.17 / 6.67 on that seed. Across these four experimental runs the average was 4.00 cities, 11.29 technologies, and 7.04 civics; these figures do not represent the post-revert code. This is another reason not to retain the forced Monument queue based on the current evidence. Rerun seeds without that queue before treating them as current-code measurements. The four runs are not the required 10-seed, single-version acceptance sample.

The post-revert version was rerun across seeds 12345, 23456, 34567, and 45678: turn-100 averages were 3.96 cities, 11.34 technologies, and 7.04 civics per major. On seed 23456, the per-city culture diagnostic showed new population-1 cities with no Monument producing only 0.2 Culture, while Monument cities generally produced 2.6–5.3. The Monument rule was then changed to permit population-1 cities after the Settler pipeline target is met. Paired seed 23456 produced 4.00 cities, 11.17 technologies, and 7.17 civics, versus 4.00 / 11.17 / 6.33 without that rule; runtime shifted from 154.2s to 137.8s. Independent seed 34567 produced 4.00 cities, 11.33 technologies, and 8.00 civics, compared with 4.00 / 11.50 / 7.67 before the change. Seed 12345 produced 4.00 cities, 9.50 technologies, and 7.67 civics, versus 3.67 / 10.50 / 7.50; its per-major positive net gold rate was 5/6 and only 4/6 majors had 3+ population-2 cities. Seed 45678 reached 4.33 / 11.17 / 7.17; 5/6 majors had positive net gold and 5/6 had 3+ population-2 cities. Seed 56789 reached 4.67 / 10.83 / 7.83; only 4/6 had positive net gold, though all six had 3+ population-2 cities. Across these five runs with the population-1 Monument rule, averages were 4.20 cities, 10.80 technologies, and 7.57 civics. A rough pre-rule comparison assembled from different runs/builds was 4.10 / 11.33 / 7.10; it suggests a culture gain with a research and economy tradeoff but is not a clean paired baseline. A Campus-before-Monument guard was tried on seed 12345; research stayed at 9.50 and civics fell from 7.67 to 7.50, so that guard was removed. This Monument change is still not accepted: complete the paired profiles and tune it only if the research and economy gates can also pass. The all-seed completion gates remain unmet.

### Current Monument rule, crowded-map check

Prince 4+4, 50x30, seed 23456 at turn 70: averages were 2.75 cities, 6.75 technologies, and 5.75 civics per major. Three of four camp windows showed clearing/approach (75%), but the window sample is too small to judge the 10-seed gate. Three of four majors had positive net gold; city count and Settler path progress do not yet pass the crowded-map acceptance gate. A Rome Settler was newly spawned with 2 moves, awake, and no target; a Sumerian Settler retained a legal target 5 tiles away. Neither is evidence of a stuck-order loop. The benchmark now reports Settler activity flags and city-by-city Culture to make these diagnoses direct.

Military stress Prince 4+0, 50x30, seed 45678 with the population-1 Monument rule: at turn 100 the majors averaged 4.75 cities, 11.25 technologies, and 8.50 civics; only 2/4 had positive net Gold. Two camp windows were eligible and one showed response; no war or foreign-city capture occurred. The sample is too small to pass the camp gate, and no war meant the attack-progress gate could not be exercised. The benchmark now includes AI–AI attitude, denouncement, friendship, borders, and war duration. In the repeat run, Rome was friends with all three met majors, with stored attitudes 32.5–53.75; Persia's recorded relation to Rome was also friendly at 28. The observed diplomatic state remained well above the AI's aggression threshold, so this seed does not show the war logic malfunctioning; more seeds are needed to check whether hostile relations ever develop.

### Dynamic Monument gate experiment

Changed Monument priority to require the empire to have at least two more completed technologies than civics, to avoid diverting production while the Civic tree is keeping pace. On seed 12345 this yielded 3.83 cities / 10.50 technologies / 7.50 civics versus 4.00 / 9.50 / 7.67 with the ungated population-1 rule. On seed 23456 it yielded 4.00 / 11.17 / 6.50 versus 4.00 / 11.17 / 7.17. Only 4/6 majors had positive net Gold on seed 12345 under this rule. Reducing the gap threshold to 1 changed neither seed's outputs, so the code retains threshold 2. The gate recovers some research on one seed but loses civic progress on the other; two seeds do not establish a robust balance. Keep evaluating against the 10-seed profiles.

Tried a temporary production focus on Settler/Monument cities when balanced food surplus was at least 2. On seed 23456 with the same Civic/Technology gap rule, output fell from 4.00 / 11.17 / 6.50 to 3.83 / 10.83 / 6.33 cities / technologies / civics; average net Gold fell 1.43→0.43 and average cities with population 2+ fell 2.83→2.33. Positive-net-Gold majors remained 4/6. Rome and Kongo entered a war six turns before the end, without a city capture; the war makes this a whole-AI paired result, not an isolated citizen-assignment effect. The production-focus change was removed because it showed no improvement in the combined results.

### Corrected crowded-map progress sample and military diagnostic

Using the current population-1 Monument rule, the corrected crowded Prince profile (4 majors + 4 city-states, 50x30, 70 turns) was run on five seeds, 23456–67890. Major-owned cities averaged **2.65 per major**, technologies **6.90**, and civics **5.40**. The profile is still short on early expansion. Eight Settler windows had a legal saved target and path; all eight showed movement or founding. Seed 56789 had no eligible target window, so this is not enough to pass the gate: record target-acquisition coverage and extend to all 10 seeds. Seed 23456 alone had 2/2 eligible windows progress after correcting the benchmark's false stall classification.

The current military-stress version (4 majors, no city-states, 50x30, 100 turns) was checked on seeds 45678 and 56789. Neither produced a war, so the war-progress behavior remains untested. Across both seeds, 9 camp windows were eligible and 6 showed clearing or approach (**67%**, below the 75% target). Seed 45678 had 1/2 successes; seed 56789 had 5/7. Diagnostic logging on seed 56789 found a Rome camp that remained while the nearest recorded force moved from distance 2 to 10 (the initial Slinger at 49 HP was gone by the end of the window), and a Mali camp where a 28-HP Warrior was replaced by units at distance 4. These snapshots do not prove the exact cause; the support rule below is an experiment, not a verified root-cause fix.

### Camp-support rule paired experiment

Added a rule for a unit below 55 HP at distance 3 or less from a camp to withdraw when no other healthy friendly military unit is within 3 of that camp. The existing emergency retreat threshold below 45 HP remains. This aims to avoid repeatedly feeding a lone damaged unit into a camp while still allowing healthy units to converge.

Paired military seed 56789 changed from 5/7 to 6/7 camp windows (71%→86%). Cities shifted 5.00→4.50 average, technologies 10.50→10.75, and civics 7.25→7.50. Seed 45678 changed from 1/2 to 2/2 camp windows (50%→100%); cities, technologies, and civics were unchanged at 4.75 / 11.25 / 8.50. The older net-Gold comparisons in these runs used the invalid double-subtraction formula noted above and must be disregarded.

Standard seed 12345 (6+6, Prince, turn 100) with the rule averaged 4.00 cities, 9.50 technologies, and 7.83 civics. The prior current-code broad-Monument run on the same seed was 4.00 / 9.50 / 7.67. Positive-net-Gold majors were 4/6, compared with 5/6 in the earlier run; four of six had at least three population-2+ cities. Ten of ten Settler windows with a valid path showed progress. This is consistent with no large research or expansion regression, but the gold difference and camp behavior in this profile need more seeds.

An expanded military-stress sample with the camp-support rule used five seeds: 45678, 56789, 23456, 34567, and 67890. Four seeds produced an eligible camp window; 14 of 17 eligible windows showed a clear or approach (**82%**). Seed 67890 had no eligible camp, so it does not count toward this rate. Across all five seeds the means were 4.45 cities, 10.90 technologies, and 7.70 civics. With the corrected formula, 19/20 majors had positive net Gold, and unit maintenance was 0–3 Gold per turn in the final snapshots; city/building maintenance was the larger listed expense (1–15). The sample reaches the camp-response threshold but remains short of the 10-seed profile and does not establish the other gates.

Natural AI-vs-AI wars did not occur in these five ordinary military seeds, so a separate **war-execution stress fixture** was added to the benchmark CLI: append `war-stress` after the normal arguments. From turns 30–80 it looks for a met, legally attackable pair where the attacker has at least 1.25× military strength and the defender has at least 20 strength, then declares a synthetic Surprise War and measures the following 10 turns. It is not evidence that the AI chose to declare war. On seed 34567, Rome started at 2× force on turn 60 against Byzantium, caused 45 HP of unit damage within 10 turns, captured no cities, and had already made peace by the end of the measurement. This passes the objective-progress gate for that one stress case. A seed where the defender had no units (seed 23456, apparent 40× ratio) was excluded as a degenerate fixture and cannot be used to judge war execution. More eligible stress pairs are required.

A second valid war-execution stress run on seed 12345 selected Rome against Vietnam at 4× force on turn 44. In the next 10 turns Rome caused 108 HP of damage and had one military unit within two tiles of a target city; it captured no city and made peace before the window ended. Together with seed 34567, objective progress occurred in **2/2 valid stress cases**. Both were synthetic declarations, the attackers made peace within the measured window, and the sample is too small to establish reliable natural-war behavior or campaign success.

### Corrected Standard 5-seed gate audit (before Settler reservation/recovery)

After fixing the net-Gold formula, the current AI was measured on Standard Prince seeds 12345, 23456, 34567, 45678, and 56789 (6 majors + 6 city-states, 100 turns). Major-owned cities averaged **4.10**; only **21/30 (70%)** had at least four cities, below the 80% gate. Technology median was **10** and all 30 reached at least 8, meeting the technology gates for this partial profile. Civic median was **8**; 26/30 reached 7 civics, so the median gate fails while the 80%-at-7 gate passes. Correct net Gold was positive for **28/30 (93%)**, meeting that economy gate, but only **19/30 (63%)** had at least three population-2+ cities, below the second economy gate. The 12-turn Settler tracker recorded 43/48 eligible windows with movement or founding (90%); targetless settlers are excluded, and this is not the crowded-map profile.

The five Standard runs took 124.6–181.3 seconds before the settle-distance trial. Increasing the site-ranking penalty from 1.5 to 2.5 points per hex did not change average cities on paired seed 23456 (3.17) or 34567 (4.67). Eligible Settler windows were 7/9→7/11 on seed 23456 and 9/12→9/9 on seed 34567; no additional progress event was gained on either seed. Runtime on seed 34567 increased 181.3→238.4 seconds (+31.5%), exceeding the 25% regression ceiling. The distance penalty was reverted. In the post-trial seed 34567 diagnostics, Canada still had two Settlers on a coastal tundra pocket, Shipbuilding at 61/200, and no reachable founding target. The remaining work is to address navigation unlock timing/coverage without derailing research or runtime; this heuristic did not solve it. These 5-seed Standard values predate the later Settler reservation and no-progress recovery edits and must be rerun before treating them as current-code gate results.

### Settler target reservation and blocked-route recovery

At turn 130 in seed 34567, two Kongo Settlers repeatedly shared the target `-2,6`. One unit kept the same position and path length across four 12-turn windows despite having movement available. The AI accepted a route found with unit occupancy ignored, then retained the target when it could not execute that route. Added one-settler-per-target reservations, plus target release and an alternate route search after a no-movement attempt. A seed 34567 Standard paired run with reservation only had 4.67 cities, 10.83 technologies, 8.17 civics, 4.47 net Gold, and 9/11 Settler windows progressed at turn 100. With blocked-route recovery, Kongo founded a third city, the empire averaged 4.83 cities, 10.83 technologies, 8.17 civics, 4.80 net Gold, and 10/11 eligible Settler windows progressed. The end state had no duplicate targets. Runtime rose 202.9→211.7 seconds (+4.3%), within the 25% limit. This is a promising single-seed paired result; rerun the full Standard and crowded profiles on the current code before accepting the rule broadly.

The current crowded-map profile was rerun on 10 seeds (23456–11234), Prince, 4 majors + 4 city-states, 50x30, turn 70, with the corrected site-eligibility and path-cost-progress instrumentation. At each 12-turn sample, the benchmark searches for a legal site with a path even when the Settler has no saved target. Across 61 Settler observations, all 61 had a legal reachable site and all 61 either founded a city or reduced path cost within the next 12 turns (**100% site coverage, 100% progress**). No duplicate saved targets or stalled examples remained at final snapshots. Average cities were 2.70, technologies 6.75, civics 5.20. This passes the crowded Settler-progress gate on these 10 seeds, but does not clear the Standard expansion gate; average turn-70 city count remains low. Per-seed means: cities 2.00–3.25, technologies 5.50–8.50, civics 4.50–6.25.

### Current-code 10-seed military profile (2026-12-05)

Ran Prince, Standard speed, 4 majors, no city-states, 100 turns on seeds 45678, 56789, 23456, 34567, 67890, 78901, 89012, 90123, 10123, and 11234, with the synthetic war-stress fixture enabled.

- AI responded to **68/89 (76.4%)** eligible barbarian-camp windows within 15 turns, just above the 75% gate.
- Nine seeds had an eligible force-advantage stress war. **7/9** showed damage or units near a target city within 10 turns. In the other two, neither side was eliminated and the war had ended by the sample point, so the AI made peace rather than continuing without progress. Seed 11234 had no eligible force advantage and is excluded from this ratio.
- Natural AI wars were active in two of ten seeds (four majors total at turn 100). This is evidence of occasional war selection, not enough to validate strategy choice across matchups.
- Military-profile per-major medians: 4 cities, 11 technologies, 7 civics; mean net Gold 3.53 and mean population-2+ cities 3.23. The no-city-state setting differs from the Standard empire profile and these values are diagnostic only.
- This profile does not yet measure the unit-control gate for every legal action. The war fixture checks a narrow attack objective, not exploration, camp approach, support movement, healing, or repeated no-op orders.

The benchmark result now records whether the stress war ended in peace (`reassessedPeace`) and treats either objective progress or an actual peace as an acceptable 10-turn outcome. Re-running the two no-progress cases confirmed both made peace with six treaty turns remaining. Therefore all nine eligible stress wars either made objective progress or were explicitly reassessed and ended in peace (**9/9 acceptable outcomes**).

### Rejected mature-city culture-focus trial

Temporarily assigned the highest-culture population-4+ city to Culture focus while its civilization had fewer than nine civics. On the same three seeds (12345, 23456, and 34567), city mean changed from **4.00 to 3.89**, civic mean from **7.78 to 7.78**, technology mean from 10.39 to 10.45, and net Gold from 5.90 to 5.23. Seed 34567 gained a fraction of a civic, but seeds 12345 and 23456 did not; expansion and Gold regressed. The focus change was removed.

### Rejected wider Settler pipeline trial

Raised the empire-wide target to one Settler commitment per missing city (maximum five instead of the current four). On the same three paired seeds, mean cities were **4.00 both before and after**; mean technologies stayed 10.39, civics 7.78, and cities with population 2+ 2.89. Mean net Gold changed 5.81→5.90, a small seed-level fluctuation. The rule did not increase founding or path-progress counts, so the wider pipeline was reverted. This suggests Settler commitment count alone is not the main expansion bottleneck.

### Military fallback after blocked attacks (2026-12-05)

In the 10-seed military profile above, unit action coverage was 8,589/8,945 (96.0%). Inspection found that `moveAndAttack` returned “handled” even when pathfinding and attack both failed, preventing the unit from trying its next objective. Changed it to report success only after an attack, movement, or movement-point expenditure. TypeScript and the production build pass.

The same 10 seeds were rerun as a paired comparison. Action coverage rose to **8,721/8,817 (98.9%)**; seven of ten seeds reached at least 99%, and the lowest was 96.4%. The number of eligible action windows changed with the resulting game states, so compare rates as well as counts. Camp response improved from **61/79 (77.2%) to 65/79 (82.3%)**. Settler progress remained effectively unchanged at **99/102 (97.1%) to 98/101 (97.0%)**. All nine eligible stress wars still had objective progress or ended with an explicit peace reassessment. Aggregate cities changed 4.70→4.68 per major, technologies 10.85→10.73, civics 7.73→7.70, net Gold 4.55→4.51, and cities with population 2+ 3.48→3.45. These small economy/research differences are a regression signal to monitor, not evidence of a meaningful decline; the civics target remains unmet either way.

This clears the current military unit-action percentage target on this profile, but the observer is a proxy: it treats any reachable move or legal attack as an available action and cannot tell whether staying still was tactically correct. The remaining 96 missed windows were mostly Warriors and Slingers; Settlers at their empire target and units waiting to heal can also be counted, so the metric needs further classification before treating it as an exact measure of useful decisions. No repeated same-target orders were observed in either run. No city was captured in any 10-turn stress window, so the war test demonstrates approach/damage/peace reassessment only, not reliable conquest. This does not pass the broader diplomacy, research, or expansion gates and is not a Civ VI equivalence claim.

### Current-code Standard 10-seed confirmation after military fallback (2026-12-05)

Ran the full Prince Standard profile on seeds 12345, 23456, 34567, 45678, 56789, 67890, 78901, 89012, 90123, and 10123 (6 majors + 6 city-states, turn 100) after the `moveAndAttack` fallback fix and before the Settler target-marker cleanup below.

- Mean cities: **4.42 per major**; **41/60 (68.3%)** had at least four cities. This misses both expansion gates (mean ≥5; at least 80% with ≥4).
- Technology median: **11**; **57/60 (95.0%)** had at least eight. Both research gates pass.
- Civic median: **8** (7.5 using the even-sample average-of-middle-two convention); **55/60 (91.7%)** had at least seven. The median ≥9 gate fails, while the ≥7 coverage gate passes.
- Net Gold was positive for **58/60 (96.7%)**, passing the Gold gate. **42/60 (70.0%)** had at least three population-2+ cities, below the 80% economy gate.
- Settler route progress was **152/155 (98.1%)**; this indicates route progress where eligible but does not explain low mean city count by itself.
- The action observer reported **11,820/12,071 (97.9%)** eligible actions and one repeated order. A follow-up isolated the repeated order to a Settler whose civilization had reached its current city target: the AI correctly returned without spending its moves but retained an obsolete target marker. This is being corrected and the benchmark now excludes Settlers at the current city cap and during a deliberate retry wait; movement-point expenditure also counts as an action. Recompute this control metric on a future full profile before treating it as accepted.
- Standard-profile camp response was **55/87 (63.2%)**, a diagnostic below the 75% military target; the dedicated military profile is the acceptance profile. Mean runtime was **164.7 seconds** (range **127.9–231.5**). No resource deals were active at turn 100; legal trade opportunities and AI deal evaluations are not instrumented, so diplomacy remains unverified.

The Standard profile therefore passes technology and positive-Gold coverage, but still fails expansion, civic median, population growth, and camp-response diagnostics. The result does not establish Civ VI-level competence.

### AI-to-AI trade evaluation (2026-12-05)

The AI previously queried an opposing civilization's resource need only when that opponent was human, so the automatic AI-to-AI resource trade path could never select the opponent as the buyer. It now evaluates needs for AI counterparts too and applies completed AI-to-AI transfers through `transferTradeResource`. The trade table now also leaves an offer pending for the human whether the human would buy from or sell to the AI; previously an AI seller silently completed a human buyer's request. `git diff --check` and the production build pass.

The initial three-seed natural run (12345, 23456, 56789) produced no resource deals. Instrumentation showed 258 resource-shortage evaluations, but all lacked matching seller stock. The AI now checks both trade directions and reserves strategic supplies needed for its own unlocked units. Re-running these three seeds after that rule kept city counts, technologies, civics, Gold, growth, camp responses, Settler progress, and unit-action counts identical to their paired baselines; all three still had no natural trade with available stock. Controlled Base Game and Gathering Storm fixtures separately verify real transfer behavior. These results validate the narrow execution paths, not natural trade frequency or broad diplomatic competence.

### AI-to-AI trade stress fixture follow-up (2026-12-05)

Added the optional `ai-trade-stress` benchmark profile. It creates a controlled Iron shortage for one major and a valid improved Iron copy for a second major, isolates their diplomatic relationship, and records trade decisions plus the resulting active contract. A one-turn fixture successfully completed a strategic-resource transfer with one active contract and no transfer error.

The first two-turn fixture was invalid: it gave the seller exactly one Iron copy, and the AI sold its only access. The other civilization then bought that same copy back, creating reciprocal contracts. Added a seller reserve check: base/Rise & Fall AI keeps one improved copy of each strategic resource needed by an unlocked unit; Gathering Storm AI keeps its unit-demand stockpile target. A corrected Base Game fixture gives the seller two valid, improved Iron copies. Across its two turn windows it produced exactly one completed contract, left one active contract, and both buyer and seller retained one Iron access; no reverse trade or transfer failure occurred.


The Gathering Storm fixture also completed a lump-sum transfer without a transfer error. At the decision point the seller had its reserve and no unmet Iron need; in its following economy phase it spent 20 Iron to pay for its queued Swordsman (`resourcePaid: true`). The buyer retained 20 Iron and no longer requested Iron. This verifies the transfer and its interaction with unit production for this fixture, not broad Gathering Storm trade quality. All three natural seeds (12345, 23456, 56789) completed after disabling the unused Vite WebSocket in the benchmark runner and matched their paired gameplay metrics. No naturally eligible trade completed on these seeds; shortage evaluations remained no-stock.

### Current-code Standard 10-seed audit after reachable-city targeting (2026-12-06)

Reran the full Prince Standard profile, six majors plus six city-states, 100 turns, on seeds 12345, 23456, 34567, 45678, 56789, 67890, 78901, 89012, 90123, and 10123. This run includes reachable-city military targeting and the corrected Trader eligibility filter (units already on trade routes, or at a city with no legal route assignment available, are not counted as having a useful move).

- Mean cities: **4.62/major**; **44/60 (73.3%)** reached at least four. Both expansion gates fail.
- Technology median: **11**; **56/60 (93.3%)** reached at least eight. The research gates pass.
- Civic median: **7**; **54/60 (90.0%)** reached at least seven. The ≥9 median gate fails.
- Net Gold was positive for **56/60 (93.3%)**, passing the Gold gate. **43/60 (71.7%)** had at least three population-2+ cities, below the 80% target.
- Settler progress was **146/148 (98.6%)** eligible route windows.
- Unit action coverage was **11,754/11,815 (99.5%)** with no repeated no-op orders. The observer excludes units that are asleep, fortified, escorted, already assigned to a Trade Route, or waiting at a city with no legal Trade Route to establish.
- Standard-profile camp response was **60/84 (71.4%)**; this is a useful diagnostic, but the dedicated military profile remains the acceptance profile. Runtime averaged **197.2 seconds** (range **140.2–282.5**).

The reachable-city change removed the repeated no-progress retreat/fallback decisions from seed 10123. The earlier three-seed military action aggregate of 2,782/2,786 was collected before the Trader-wait eligibility correction and is not comparable to the corrected action metric. This 10-seed audit still fails expansion, civic median, and population growth. The camp diagnostic is also below 75%. Diplomacy quality and natural-war choices remain unverified on this profile, so the AI is not complete.

### Multi-need resource trade and evaluation cost (2026-12-06)

The trade selector previously examined only the first unmet resource for each civilization. It now considers all strategic-resource shortages and lets an Amenity-short civilization request an actually available, distinct Luxury from its trade partner. Luxury demand is bounded by current city Amenity deficits and each Luxury's city coverage, rather than treating every absent Luxury in the ruleset as a simultaneous need. Seller-side needs are reused while evaluating candidates to avoid repeating city-stat calculations.

The controlled `ai-trade-multi-need-stress` run begins with Horses and Iron both unmet, while only Iron is available from the partner. It asserts that exactly one Iron contract completes, no transfer fails, and Horses remains unmet. Human-offer acceptance/rejection fixtures and the ordinary one-resource stress fixture also pass. These fixtures validate the deal path and choice of a later shortage; they do not establish broad diplomatic competence.

Ran three natural Prince Standard seeds (6 majors + 6 city-states, 100 turns): 12345, 45678, and 78901. City, technology, civic, population, and Gold results were identical to the paired run before the optimization. Across the 18 majors, mean cities were **4.50**, **13/18 (72.2%)** founded at least four cities, technology median was **10.5** with **16/18** reaching eight, civic median was **7** with **15/18** reaching seven, **12/18** had three population-2+ cities, and all 18 had positive net Gold. Thus research's two gates pass in this sample; expansion, civic median, and population coverage still fail. One AI-AI Luxury contract completed; no strategic-resource contract completed; there were 455 no-stock evaluations and no failed transfers.

Runtime was **156, 169, and 235 seconds** (mean **186.7 seconds**). On these same seeds, before limiting redundant Luxury candidates and reusing seller need calculations, runtime was **386, 386, and 231 seconds**. The two slowest seeds improved by about 60% and 56%; the third was about 2% slower. This is a three-seed runtime sample, not the full stability profile. The trade change did not alter the measured core empire metrics on these paired seeds, and does not pass the full AI completion gates or establish Civ VI-level play.

Expansion timeline follow-up on seed 78901 found a concrete low-expansion outlier: India had one city at turn 100 and a Settler stranded on a one-tile shore, with adjacent tiles all Coast. It had Shipbuilding selected at 191/200 Science, so this run ended just before the embarkation route completed. Kongo had three cities; its first two Settlers were produced around turns 40 and 70 and founded around turns 80 and 100. Rome, China, Maya, and Zulu each reached six or more cities. This points to a navigation delay for isolated starts and slower Settler throughput for some civs, but one seed does not justify changing the expansion priorities; the 10-seed gate remains the deciding profile.

### Threatened Settler guard trial (2026-12-06)

Added a tactical fallback: after taking any legal attack, a nearby AI military unit moves beside a Settler if a visible Barbarian is within two tiles and no other military unit is already guarding it. The guard holds position for the turn rather than abandoning the civilian to pursue a distant camp or objective. Benchmark instrumentation now records Settlers removed or captured between turns separately from Settlers consumed to found a city.

On the same three Prince Standard seeds (6 majors + 6 city-states, 100 turns), paired totals changed as follows: cities **81→80**; majors with at least four cities **13/18→15/18**; technology median **10.5→10.5** and majors reaching eight **16/18→16/18**; civic median **7→7** and majors reaching seven **15/18→16/18**; majors with at least three population-2+ cities **12/18→14/18**; positive net Gold **18/18→18/18**; camp response **16/23→18/25**; useful unit actions **3,320/3,369→3,405/3,412**, with zero repeated no-op orders in both variants. Mean runtime was **186.7→184.3 seconds**. These are mixed results: the Standard profile camp diagnostic remains below 75%, and a larger run is needed before deciding whether to retain the guard.

Completed the paired Prince Standard 10-seed rerun on the same fixed seeds as the current no-guard result. Results were: mean cities **4.62→4.47**; at least four cities **44/60→46/60 (76.7%)**; technology median **11→11**, with **55/60** reaching eight in both; civic median **7→7**, with **54/60→55/60** reaching seven; positive net Gold **57/60→55/60**; at least three population-2+ cities **43/60→46/60 (76.7%)**; Standard-profile camp response **60/84→62/92 (67.4%)**; useful unit actions **11,878/11,941→11,876/11,891**, with zero repeated no-op orders. Mean runtime was **258.6→214.3 seconds**. The guard improves four-city coverage, civic coverage, population coverage, and runtime, but lowers mean cities, Gold coverage, and the camp diagnostic. Expansion mean, 80% city coverage, civic median, and 80% population coverage still fail.

The dedicated paired Prince military 10-seed profile (4 majors, no city-states, 100 turns, `war-stress`) showed cities **4.35→4.55** on average, at least four cities **28/40→31/40**, population-2+ coverage **27/40→29/40**, positive net Gold **37/40→38/40**, and camp response **68/89→74/92 (80.4%)**. War-objective progress occurred in **8/8** guarded seeds with an eligible stress situation, versus **7/9** in the prior profile; the other two guarded seeds had no eligible force advantage and are excluded from that denominator. Unit action coverage on the guarded profile was **6,322/6,326** with no repeated no-op orders; the older paired baseline lacks this observer and cannot be directly compared. Runtime was **73.1→98.8 seconds** on average, a 35.2% increase that breaches the 25% stability ceiling for this profile.

Optimized the guard scan to consider only Settlers within three tiles of the active military unit and only visible Barbarians. A paired 3-seed military check (34567, 67890, 10123) retained the benefit: combined city count **52→55**, camp response **18/23→26/31**, and war-stress progress **3/3→3/3**. Useful unit actions were **2,700/2,703**, with zero repeated no-op orders. Mean runtime was **80.0 seconds** without guard, **148.3 seconds** with the unoptimized guard, and **95.3 seconds** with the optimized guard. The optimized version is 19.1% above baseline, below the 25% ceiling on this paired subset, and 35.7% faster than the first guarded version. This is promising, but the full 10-seed runtime profile still needs a rerun with the optimized guard before the stability gate is considered verified.

The optimized-nearby guard's full paired 10-seed military rerun is complete. It recorded camp response **76/95 (80.0%)**, useful unit actions **8,671/8,680 (99.9%)**, zero repeated no-op orders, war-objective progress **8/8** in eligible stress cases, mean **4.55 cities**, and **31/40** majors with at least four cities. Mean runtime was **81.0 seconds**, 10.8% above the same 10-seed no-guard military baseline of 73.1 seconds, within the 25% stability ceiling. The guard now passes the camp-response target in this dedicated profile and reduces Settler losses in sampled cases, though the Standard profile's mean-city, 80% coverage, civic, and population gates remain unmet.

Tried precomputing guard candidate lists once per AI turn. The paired three-seed game-state outputs were identical, but runtime changed **95.5→106.7 seconds**; reverted that optimization because it did not improve speed. A Standard 10-seed run with the retained nearby-only guard is required to remeasure the expansion/economy gates under the exact final behavior.

Seed 78901 identified the direct behavior: Kongo's first post-capital Settler was captured by Barbarian at turn 50 without founding a city. With the guard, that Settler survived and Kongo had four cities instead of three by turn 100; India remained at one city at turn 100 and reached two by turn 120 after completing Shipbuilding. Other civ counts shifted, leaving the six-civ total two cities lower in the guarded run, which is why the broader multi-seed result is required.

### Current-code 10-seed military profile (2026-12-06)

Ran Prince Standard speed, 4 majors, no city-states, 50x30, 100 turns, with synthetic `war-stress`, on seeds 45678, 56789, 23456, 34567, 67890, 78901, 89012, 90123, 10123, and 11234. Across the profile, camp response was **53/67 (79.1%)**, Settler route progress was **89/92 (96.7%)**, and unit-action coverage was **8,266/8,315 (99.4%)**, with zero repeated no-op orders. Six seeds produced a nondegenerate 1.25× force-advantage stress war; all **6/6** showed objective progress or a peace reassessment within ten turns. No stress case captured a city; this validates only damage/approach/peace behavior, not reliable conquest. Natural war choice and diplomatic judgment remain distinct, unverified concerns.

This military profile clears its camp, action, and synthetic war-execution thresholds on this ten-seed sample. It does not change the separate Standard 6+6 failures in expansion, civic median, and population growth.

### Reachable-city retreat and unit-action diagnostics (2026-12-06)

Added optional benchmark-only AI unit traces and adjacent-tile diagnostics. These exposed two repeatable no-progress decisions in seed 10123: injured units used `nearestOwnCity`, which ranked only by hex distance, then failed to move when that city had no legal path; units at the same position could repeatedly select an unreachable nearest city despite a farther reachable city. Updated military retreat and garrison/fallback targeting to choose a city with a route (including a route to a legal adjacent approach tile). If a critically damaged unit cannot route to any friendly city, it spends its movement fortifying instead of retaining an unprocessed order. The observer work is conditional on the benchmark callback and is not performed during ordinary gameplay.

On seed 10123, the repeated current-code profile changed from **933/947 (98.5%)** actions and 14 no-op windows to **978/978 (100%)** with no unacted eligible units. Cities shifted 5.00→4.75, technologies 10.75→11.00, civics stayed 8.00, net Gold shifted 3.88→2.88, and camp response shifted 7/9→6/9. This isolates the improvement in action completion, but one seed also shows movement in both economy and camp response.

Reran three 4-major/no-city-state military seeds with the current behavior: 34567, 67890, and 10123. Across 12 major civilizations, the sample averages 4.42 cities, 10.92 technologies, 7.92 civics, 4.57 net Gold, and 3.25 population-2+ cities. Eight of twelve had at least four cities and eight of twelve had at least three population-2+ cities. Net Gold was positive for 10/12. Camp response was 25/30 (83.3%); all 30 eligible Settler path windows progressed. After classifying Traders with active routes or with no currently legal route to assign as legitimately waiting, the unit-action observer recorded **2,782/2,786 (99.9%)** actions and no repeated no-op orders. Civic median is 7.5 and expansion coverage is 66.7%, so both miss their project gates. This 3-seed military sample is not the required 10-seed Standard profile and does not establish an overall AI improvement.

### Rejected camp-approach fallback trial (2026-12-06)

The 10-seed Standard audit showed occasional eligible units with legal movement but no state change. Code inspection found that a military unit returned immediately after selecting the nearest reachable Barbarian camp, even when `moveAlongPath` could not execute its first step that turn. Temporarily changed the camp objective to try up to eight nearby camps in distance order and continue to garrison/exploration decisions if none produced movement.

Ran paired Prince, Standard speed, 4-major, no-city-state, 100-turn benchmarks with the war-stress fixture on seeds 34567, 67890, and 10123, once with the fallback and once with the previous behavior. All recorded game-state metrics were identical: **19/21 (90.5%)** camp-response windows, **2,793/2,821 (99.0%)** eligible unit actions, zero repeated no-op orders, city means of 4.00 / 4.75 / 5.00, technologies 11.00 mean, civics 7.92 mean, and Settler progress 26/28 (92.9%).

Runtime changed from 63.7 / 97.8 / 93.2 seconds to 107.8 / 118.6 / 118.1 seconds, increases of **69%, 21%, and 27%**. Since the experiment produced no measured gameplay gain and exceeded the 25% runtime regression ceiling on two seeds, the code change was reverted. This early-return path remains a code-level suspicion, not an established cause of the missed action observations. The action observer needs better reason codes before another behavior change is justified. Expansion and civics still miss the project-wide gates.

### Human/AI trade-table offer fixtures (2026-12-05)

Added `ai-trade-human-buyer` and `ai-trade-human-seller` modes to the stress runner. With two majors and a controlled Iron shortage/surplus, both directions produced exactly one pending offer mirrored to both diplomacy records, exactly one player notification, and no resource or Gold-per-turn deal was applied automatically. The next AI evaluation was blocked by the still-pending offer. The fixture now asserts these invariants and fails if the offer is missing, duplicated, silently transferred, or inconsistent between the two parties.

For the AI seller → human buyer case, the offer contains 1 Iron for 3 Gold per turn from the human. For the human seller → AI buyer case, it contains 1 Iron for 3 Gold per turn from the AI. Both offers persist through the next simulated turn with no transfer. Calling the game's accept action in either direction created one matching resource-access contract and one correctly directed GPT contract; calling reject in either direction cleared the offer, created no contracts, and set the AI's decline cooldown. These deterministic fixtures validate offer creation and action-layer resolution. The rendered UI and natural-game offer selection still need separate coverage. The overall diplomacy completion gate remains open.

### Rejected Settler production-focus trial (2026-12-06)

Temporarily forced a city's yield focus to Production whenever its active build was a Settler, including the turn it was queued. Ran Prince, Standard speed, six majors + six city-states, 100 turns, on the paired seeds 12345, 67890, and 10123. The trial produced 74 cities / 18 majors (**4.11 per major**), versus 77 / 18 (**4.28**) in the current-code Standard audit for those same seeds. Technologies averaged **9.78** versus **10.11**, civics **7.78** versus **7.94**, and cities with population 2+ averaged **3.00** versus **3.45**. Net Gold averaged **5.72** in the trial; prior per-seed snapshots imply about **5.02** for the baseline, so this is an improvement in that one measure. Settler path progress was **34/34** and unit actions were **3,336/3,338 (99.94%)**. The city-count, research, civic, and population regressions outweigh the Gold gain, so the focus override was removed. The trial did not establish a broad expansion improvement; the production focus should not be used as a shortcut for Settler construction without a more selective model.

### Expansion timeline instrumentation and seed 67890 diagnosis (2026-12-06)

Fixed `expansion-diagnostics`: founded cities and produced Settlers are now accumulated on every simulated turn and reported per ten-turn interval. The old helper compared only at the sample boundary and therefore could not report founding/production events that occurred on intervening turns.

On Prince Standard, 4 majors + 4 city-states, seed 67890 through turn 70 (28.3 seconds), city counts were Rome 3, Poland 3, Sumeria 2, Babylon 1. First Settler production began at different times: Rome by turn 20, Poland by turn 20, Sumeria by turn 30, Babylon by turn 40. Rome founded city two by turn 30, then spent the turn-40/50 snapshots producing Heavy Chariots in the capital and a Builder in Ostia; its next Settlers were queued in both cities by turn 60. Sumeria founded city two by turn 60; Poland had three cities by turn 60 and two additional Settlers queued. Babylon had produced one Settler by turn 70 but it stood on a tile that was invalid as a city center because the tile belonged to a city-state; every adjacent tile was coast, so no land founding site was reachable without embarkation. The Settler had no target and a retry scheduled for turn 81; Babylon had Shipbuilding in progress (14/200 research) and AI navigation logic had selected it. This is a slow navigation bottleneck, not evidence that movement illegally placed the Settler. The run points to two concrete areas for later work: early city/army/building production tradeoffs and the time needed to unlock embarkation. It is one seed only and does not justify a balance change by itself.

### Rejected peaceful minimum-force reduction (2026-12-06)

Temporarily reduced the minimum military force in peacetime from one unit per city (up to two) to one empire-wide unit; retained the higher barbarian-threat requirement and raised the wartime floor. Paired Prince, 4-major + 4-city-state, 70-turn runs on seeds 67890, 34567, and 10123 had identical city counts, technology counts, population-2+ city counts, and Settler route progress. Civics increased by two total across 12 majors (60→62), while net Gold declined **67.2→58.0** across the three runs and camp response declined **12/16 (75.0%)→11/16 (68.8%)**. Unit-action rate changed from **1,492/1,493 (99.93%)** to **1,394/1,399 (99.64%)**. With no expansion benefit and weaker Gold/camp/action metrics, the change was reverted. A 70-turn sample is only a screening profile, but it gives no basis for retaining the lower defense target.

### Rejected young-city Food focus trials (2026-12-06)

Compared two temporary policies against the paired balanced-focus results for seeds 67890, 34567, and 10123 (Prince, 4 majors + 4 city-states, 70 turns). Baseline totals across the 12 majors were 34 cities, population 78, 28 cities at population 2+, 88 technologies, 63 civics, net Gold 67.2, unit actions 1,492/1,493, Settler progress 18/18, and camp response 12/16.

A blanket Food focus for every population-1 city raised results to 36 cities, population 83, and 29 population-2+ cities, but lowered technologies to 84, civics to 62, Gold to 63.4, and camp response to 12/17; action coverage also fell to 1,345/1,350. Restricting Food focus to non-capital population-1 cities gave no city, population, or camp improvement (34 cities, population 78, 28 population-2+ cities, 12/16 camps), while technologies were 87, civics 62, and Gold 59.1. Both changes were reverted: the broad policy's modest expansion gain came with weaker research/economy/camp performance, while the narrow policy had no corresponding growth gain. This 70-turn screening profile does not settle the Standard 100-turn gates.

### Reachability gate before Settler production (2026-12-06)

Added a production-time check: before queuing a Settler, the AI asks whether at least one legal founding site is reachable from that city under the current movement and border rules. It uses the existing settlement-site ranking/pathfinder and ignores temporary unit occupancy. This avoids committing production to a Settler when all founding sites require a navigation technology the civilization has not unlocked yet.

On the same three crowded-map screening seeds as the recent paired trials (4 majors + 4 city-states, 50x30, turn 70), results were:

| Seed | Baseline cities | Updated cities | Baseline Settlers with no legal reachable site | Updated |
| --- | ---: | ---: | ---: | ---: |
| 67890 | 9 | 9 | 1 | 0 |
| 34567 | 10 | 10 | 0 | 0 |
| 10123 | 15 | 15 | 0 | 0 |

For seed 67890, the prevented Settler was Babylon's stranded unit on city-state land surrounded by Coast, with no reachable founding target while Shipbuilding was still in progress. No other final Settler route changed in these paired seeds. Runtime was effectively unchanged (baseline 30.0/39.4/47.6s; updated 30.2/38.7/45.8s). Cities and wider strategic metrics were unchanged apart from small seed-level fluctuations; this fix addresses wasted Settler production and path safety, not the expansion-count gate. It passes only a three-seed screening check; recheck it on the full 10-seed profile before treating it as stable.

### Full crowded-profile confirmation of the Settler production reachability gate (2026-12-06)

Reran the 10-seed Prince crowded profile (4 majors + 4 city-states, 50x30, turn 70) on the same seed set as the saved baseline. The gate produced 113/40 = **2.825 cities per major**, versus 108/40 = **2.70**; technologies averaged **6.875** versus 6.75; civics stayed at **5.20**; net Gold averaged **5.56** versus 5.49; and population-2+ cities averaged **2.225** versus 2.15. Seven of 40 majors reached four cities, versus five before. Settler route progress was **59/60 (98.3%)** with 100% eligible-target coverage; baseline was 61/61. Camp response on this crowded profile was **31/43 (72.1%)** versus 33/41 (80.5%), a decline that must be checked against the dedicated military acceptance profile. Mean runtime rose from **30.1s to 35.6s per seed (+18.1%)**, below the 25% ceiling. The profile shows a modest expansion/research/economy gain, unchanged civics, and a camp-response regression; the production gate remains provisional until the military profile is rerun.

### Military-profile confirmation of the Settler production reachability gate (2026-12-06)

Reran the full 10-seed Prince, Standard-speed military profile (4 majors, no city-states, 100 turns, synthetic war-stress fixture) with the Settler production gate. Across 40 majors it averaged **4.475 cities**, **10.725 technologies**, **7.675 civics**, **4.34 net Gold**, and **3.20 population-2+ cities**. Unit-action coverage was **8,737/8,764 (99.7%)**; Settler path progress was **104/106 (98.1%)**. Camp response was **77/98 (78.6%)**, above the 75% acceptance threshold. Nine nondegenerate stress wars occurred; **9/9** showed damage/objective progress or an explicit peace reassessment within ten turns. No cities were captured, so conquest remains unverified. Compared with the saved same-seed 10-run military baseline, camp response rose from 68/89 (76.4%) and mean cities from 4.35 to 4.475; runtime averaged 79.9s versus 73.1s (+9.4%), within the 25% limit. Civics and Gold also rose slightly; population-2+ city count changed 3.225→3.20. The gate is retained: this is a modest improvement and prevents the verified unusable-Settler production case, while the Standard 6+6 profile still needs a fresh 100-turn confirmation.

### Current Standard 10-seed audit with Settler production reachability gate (2026-12-06)

Completed the full Prince Standard profile (6 majors + 6 city-states, 100 turns) on seeds 12345, 23456, 34567, 45678, 56789, 67890, 78901, 89012, 90123, and 10123.

- Major-owned cities averaged **4.58/major**; **44/60 (73.3%)** reached four cities. The expansion gates (mean ≥5 and ≥80% with four) still fail.
- Technology median was **11**; **57/60 (95.0%)** reached eight. Research thresholds pass.
- Civic median was **7**; **54/60 (90.0%)** reached seven. The civic median ≥9 gate fails.
- Net Gold was positive for **56/60 (93.3%)**. **42/60 (70.0%)** had at least three population-2+ cities; the population gate fails.
- Settler path progress was **146/148 (98.6%)**. At turn 100 there were 15 active Settlers, 14 with a target and one in retry/no-target state.
- Unit action coverage was **11,672/11,759 (99.3%)**; the Standard camp diagnostic was **60/85 (70.6%)** (the separate military acceptance profile is 78.6%). Mean runtime was **213.5s** (138.6–380.8s).

In the saved same-seed pre-gate Standard profile, the city mean was 4.42, 41/60 had four cities, and 25 Settlers remained active at turn 100, four with no target/retry. With the gate, 44/60 had four cities and 15 Settlers remained active, one with no target/retry. This suggests less late-game Settler backlog, but the recent full audit is still below the expansion, civic-median, and population gates; it does not establish Civ VI parity or overall completion.

### Rejected peaceful Settler-before-defense priority (2026-12-06)

Temporarily queued available Settlers before the second minimum defensive unit only when at peace and with no nearby barbarian threat; the existing threatened/war defense branch remained first. Ran all 10 crowded-profile seeds (Prince, 4+4, 50x30, 70 turns) against the full profile with the reachable-site gate but original force priority. Cities averaged **2.775** versus **2.825**, and seven of 40 majors reached four cities in both runs. Population-2+ cities averaged **2.15** versus 2.225; technologies 6.80 versus 6.875; civics 5.225 versus 5.20; Gold 5.60 versus 5.56. Settler progress was 60/61 versus 59/60, and camp response was **30/42 (71.4%)** versus 31/43 (72.1%). Unit-action coverage remained about 99.8%. Runtime increased **19.6%** (42.5s versus 35.6s per seed) without an expansion gain, so the priority change was reverted. The reachable-site production gate remains; the peaceful defense/Settler ordering remains unchanged.

### Isolated-shore Settler bootstrap (2026-12-06)

Added an exception to the reachable-site Settler production gate: when a civilization has no reachable legal site, has legal sites elsewhere, is below its city target, has no Settler commitment, lacks Shipbuilding, and an owned City Center is within three tiles of water, it may produce one Settler. The existing stuck-Settler navigation logic then researches Shipbuilding. The exception is capped at one Settler and does not relax the general reachability gate.

Diagnosis on Standard seed 34567 showed why this edge case matters. Canada started on a narrow tundra landmass (Ottawa at 40,31, continent 2); the closest legal founding sites were five tiles away across Coast, and none of the 451 legal sites had a land path from either Canadian city, even with closed borders ignored. Increasing the path-search candidate cap from 256 to 512 did not change any game-state metric on this seed (Canada still had two cities at turn 100); it was reverted because it performed extra path searches without finding a route.

An initial, broader implementation used any retrying Settler within three tiles of water to force navigation research. Its Standard turn-100 paired screening runs were mixed:

| Seed | Baseline city mean | Bootstrap city mean | Baseline tech mean | Bootstrap tech mean | Baseline pop-2+ city mean | Bootstrap |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 34567 | 5.17 | 5.00 | 11.50 | 11.00 | 3.67 | 3.83 |
| 12345 | 4.00 | 4.00 | 9.67 | 8.83 | 3.00 | 2.83 |
| 67890 | 3.67 | 3.67 | 9.50 | 9.50 | 3.17 | 3.17 |

The broad screen showed no turn-100 expansion gain. On seed 12345, Rome was wrongly diverted to Shipbuilding and finished with seven technologies rather than its baseline twelve. This version was stopped after four seeds and its broad trigger was replaced.

That broad prototype was extended to turn 120 on seed 34567 and founded Montreal on turn 110, Vancouver on turn 111, and Quebec City on turn 119. This proves the isolated-shore scenario can be unlocked through navigation research, but it is not evidence for the corrected implementation because the broad trigger also caused the Rome regression.

The current trigger is narrower: ordinary Settlers again need to stand adjacent to water before prompting Shipbuilding; only the Settler produced by the isolated-shore bootstrap can prompt it from within three tiles of water. A marker is set only when that bootstrap actually queues and is cleared after Shipbuilding or a reachable founding target. On the corrected Standard seed 12345, all six-civilization metrics matched the baseline, including Rome's 12 technologies and Horseback Riding research goal.

The corrected variant was run on Standard seed 34567 through turn 120 with expansion diagnostics. Canada founded Montreal on turn 107 and ended at three cities (two at turn 100); the broader prototype had founded three post-100 cities, so the safer trigger traded some speed for avoiding false research diversions. Across six majors, turn-120 means were **5.67 cities**, **13.67 technologies**, **10.00 civics**, **5.72 net Gold**, and **4.50 population-2+ cities**. Settler paths progressed in 21/21 eligible windows; camp response was 15/19 (78.9%); unit actions were 1,740/1,742 (99.9%) with zero repeated no-op orders. Runtime was 403 seconds with timeline instrumentation. This confirms the guarded bootstrap can produce a later maritime settlement on the diagnosed map, but one extended seed does not pass the Standard 10-seed expansion gate.

To keep routine benchmarks representative, the expensive final-state legal-site/path diagnostics are now opt-in with the settlement-site-diagnostics argument. The ordinary benchmark still emits the inexpensive city founding turn, per-city yields, and active queue progress fields.

### Path-aware Builder and Trader fallback (2026-12-06)

Seed 34567 exposed Builders repeatedly selecting a geometrically close improvement tile with no legal path. Canada had 15 Builder no-ops by turn 100 while Toronto was reachable; choosing the nearest city by straight-line distance also selected inaccessible Ottawa. The AI now rejects improvement targets without a route, follows the path it validated, and uses route-aware nearest-city fallback for both Builders and Traders. Movement to a fallback city also handles an occupied City Center by moving to an adjacent tile.

On the same Standard 6+6 seed 34567, turn-100 eligible unit actions improved from **1,167/1,184 (98.6%)** to **1,183/1,184 (99.9%)**; Canada's unacted Builders fell from 15 to zero. Mean cities remained 5.00. The remaining no-op was outside Canada. A second paired screen on seed 67890 retained the exact city, technology, civic, Gold, and population means (**3.67 / 9.50 / 7.67 / 5.92 / 3.17**). Unit actions were **1,056/1,058 (99.8%)**, with two Warrior no-ops and no repeated failed orders. At turn 120 on seed 34567, Canada still had zero Builder no-ops; the remaining idle units were Great Scientists. This supports the route-aware fallback without a measured economy or expansion regression; it is a two-seed screen, not full military-profile acceptance.

#### Bounded Builder route search: performance screen

The ranked route-aware Builder search was then measured on Standard turn-100 seed 56789. Cities, technologies, civics, net Gold, and population-2+ cities exactly matched the saved baseline (**5.00 / 11.00 / 8.00 / 4.52 / 3.67**); actions were **1,289/1,290 (99.9%)**, with zero repeated no-op orders. Runtime was **266.8s**, versus **187.9s** in the saved baseline (+42.0%), so this implementation did not meet the 25% runtime-regression ceiling on that seed. The previous unbounded path-aware version on a later paired run took 336.9s with the same game metrics, so ranked search materially reduced that run's runtime but did not restore the original baseline on seed 56789.

On Standard seed 34567, the 16-target cap took **271.7s**; reducing it to four candidates took **260.4s**, with empire means 5.00 cities, 10.83 technologies, 8.33 civics, 4.93 net Gold, and 3.83 population-2+ cities; unit actions were **1,183/1,184**. The earlier all-candidate path-filter run took **242.7s**, so these timings are noisy and the four-target cap did not show a consistent speedup. With a one-target cap, seed 56789 took **194.0s** (+3.3% versus its saved 187.9s baseline), retained identical city/research/economy means, and had 1,288/1,289 unit actions (99.92%). On seed 34567, one target reduced runtime to **246.5s** but action coverage dropped to **1,170/1,188 (98.5%)**, including idle Builders, so that setting was rejected. The active two-target cap took **226.8s** on seed 34567 and **228.4s** on seed 56789. On both seeds, city/research/economy metrics matched the preceding route-aware run; unit actions were 1,183/1,184 (99.9%) and 1,289/1,290 (99.9%), respectively. A third screen on seed 12345 took **150.1s**, with 4.00 cities, 9.67 technologies, 8.00 civics, 5.22 net Gold, and 3.00 population-2+ cities; action coverage was **928/965 (96.2%)**. Across these three selected seeds, weighted unit-action coverage was **98.9%** (3,400/3,439) with zero repeated no-op orders, but camp response was only **24/38 (63.2%)**, below the 75% response target. This camp result is a signal for the military audit, not a full profile because these Standard seeds include city-states and use a different camp sample than the 10-seed military profile. Compared with the preceding unbounded route-aware implementation, the two-target version reduced runtime by 29.2% on 34567 (320.5→226.8s) and 32.2% on 56789 (336.9→228.4s), while preserving those game-state means. This is a three-seed performance and action-coverage confirmation, not full final-code Standard coverage. The older saved 34567 baseline (380.8s) predates the reachable-settler correction and had different city/Gold/population metrics; it is not directly comparable. No overall AI acceptance gate is claimed as passed.

### Rejected one-population Food-focus trial (2026-12-06)

Temporarily switched every AI city to Food focus while it had one population, returning it to Balanced after reaching population two. The paired three-seed screen (Prince Standard, 6 majors + 6 city-states, turn 100; seeds 12345, 34567, 56789) produced means of **4.39 cities**, **10.50 technologies**, **7.94 civics**, **5.54 net Gold**, and **3.33 population-2+ cities**. The two-target baseline on the same seeds was **4.67 / 10.50 / 8.11 / 4.89 / 3.50**. Gold improved, but city count, civic count, and population growth regressed; Settler route progress also fell from 48/49 to 50/52 windows. Camp response was 24/38 (63.2%) in the baseline versus 31/47 (66.0%) with Food focus, still below the 75% response target. The Food-focus change was reverted. This rejects the blunt rule; city growth and expansion still need a strategy that preserves production and Settler progress.

### Non-religious Holy Site overproduction correction (2026-12-06)

`aiCityProduction` already capped its explicit Holy Site objective at one commitment for most AI victory goals (two for Religion), but `queuePreferredDistrict` separately assigned every non-religious Holy Site priority 155. That bypassed the commitment cap and made repeat Holy Sites outrank Campus, Commercial Hub, Harbor, and Theater Square after the intended target was met. Queue selection now gives that priority only while the shared commitment target is unmet; afterward it falls below the core economic/science districts. Religion-focused civs retain the higher priority for their second required site.

Paired Standard turn-100 runs on seeds 12345, 34567, and 56789 preserved the exact city, technology, civic, Gold, population, Settler-progress, camp-response, and unit-action metrics. On seed 34567, Rome's remaining district queues changed from five Holy Sites in seven cities to one Holy Site, four Campuses, an Arena, and one Catapult; mean runtime changed from 226.8s to 214.2s. On seed 56789, Rome's queues changed from one Holy Site to one Campus with its other military queues unchanged; runtime was 193.5s versus 228.4s. Seed 12345 also showed the intended single Holy Site in Arabia rather than three. These are useful production-choice corrections without an observed regression, but they did not lift the overall expansion, civic, or population gates; the 10-seed Standard audit still needs rerunning on the final code.

An extended Standard seed 34567 run to turn 120 ended at **5.67 cities**, **13.83 technologies**, **10.00 civics**, **5.72 net Gold**, and **4.50 population-2+ cities**. Settler progress was 21/21 eligible windows, camp response 15/19, and action coverage 1,740/1,742 (99.9%). A prior 120-turn run on this seed reached the same city and population means, 13.67 technologies, 9.83 civics, and 5.90 net Gold. The small research/civic difference is consistent with the freed district queue but cannot be attributed confidently from a single run; runtime also differed (539s versus 476s) and the runs did not use identical instrumentation. This is an extended single-seed screen, not proof that the Holy Site change improves the broad AI gates.

### Standard 10-seed audit after Holy Site and Builder routing changes, before Builder commitment guard

Ran Prince, Standard speed, 6 majors + 6 city-states, 100 turns, on seeds 12345, 23456, 34567, 45678, 56789, 67890, 78901, 89012, 90123, and 10123. This includes the two-target Builder route bound and the Holy Site commitment-aware district priority.

- Mean cities: **4.62/major**; **44/60 (73.3%)** reached four cities. Both expansion gates fail.
- Technology median: **11**; **55/60 (91.7%)** reached eight technologies. Research gates pass.
- Civic median: **7**; **54/60 (90.0%)** reached seven civics. The ≥9 median gate fails; the coverage gate passes.
- Positive net Gold: **57/60 (95.0%)**, above target. **43/60 (71.7%)** had at least three population-2+ cities, below target.
- Settler path progress: **145/147 (98.6%)** eligible windows. This does not include targetless/no-route Settlers and cannot by itself establish successful expansion.
- Unit actions: **11,883/11,946 (99.5%)**, with zero repeated no-op orders. Camp response was **60/84 (71.4%)**, below the 75% diagnostic.
- Runtime averaged **200.3s** per seed (143.8–279.6s).

Compared with the previous 10-seed Standard audit on the same seeds, mean city count stayed at 4.62 and the four-city rate at 44/60; civic median stayed 7, and population growth remained below target. The production-priority bug was fixed without changing those outcomes on this profile. This audit establishes that research, Gold, Settler path progress, and unit-action coverage met their numeric gates before the Builder commitment correction; expansion, civic median, and population growth did not. The dedicated 10-seed military profile remains the acceptance profile for camp response and should be rerun after military changes. Diplomacy quality and natural war decisions remain unverified. This is not Civ VI parity or overall AI completion.

### Queued Builder commitment guard (full Standard audit)

Like the existing Settler counter, the Builder counter now includes active Builders in city production queues. The old rule counted only completed Builders, so a civilization with zero completed Builders could queue one in every idle city during the same AI turn, despite its one-Builder target (two for a religious civilization). On the saved 10-seed baseline, the four screened seeds had **15 simultaneous Builder queues** at turn 100 (seeds 12345, 34567, 67890, 10123); with the commitment guard, those same seeds ended with **7**.

The full Standard 10-seed audit with this guard averaged **4.435 cities**, **10.835 technologies**, **7.717 civics**, **5.031 net Gold**, and **3.333 population-2+ cities** per major. It had 56/60 positive-Gold majors, 44/60 with at least three population-2+ cities, Settler progress of 146/148, camp response of 60/87 (69.0%), and unit-action coverage of 11,847/11,909 (99.5%), with no repeated no-op orders. The per-major technology median is 11 (56/60 reached 8); the civic median is 7 (54/60 reached 7). Expansion, civic median, population coverage, and the Standard-profile camp diagnostic remain below their gates. Mean runtime was 178.5s. Counting queued Builders prevents same-turn over-commitment; it has not demonstrated an overall AI improvement against the preceding baseline.

### Rejected early Theater Square priority trial

Raised the generic Theater Square score from 62 to 90 while a civilization had fewer than eight completed Civics, leaving Campus and Commercial Hub ahead. On paired Standard seeds 12345 and 34567, every aggregate metric and the per-major end-state summary were unchanged. The rule was reverted because those maps did not present a Theater Square choice that altered production. This result does not test a culture-focused map where district choices differ; further Civic work should first identify which available build/action is delaying culture.

### Turn-120 expansion horizon check

Extended the unchanged Standard Prince seeds 12345 and 34567 from turn 100 to turn 120 to check whether Settler backlogs mature shortly after the main gate. Mean cities rose from 4.00 to **4.83** in seed 12345 and from 4.67 to **5.67** in seed 34567. Mean Civics rose 8.00→9.33 and 8.33→10.00, respectively. Population-2+ city coverage reached 5/6 and 6/6. Expansion does continue after turn 100, but it remains uneven: Vietnam and Gran Colombia stayed at three cities in seed 12345; Canada was at four in seed 34567. The turn-100 gate remains the comparison standard, and this two-seed extension does not establish broad performance.

### Rejected Settler queue reprioritization

Turn-120 inspection found small empires with no Settler in the active production pipeline because every city was committed to a project, building, or district. Tested moving a Settler ahead of an early non-military queue item while retaining its invested Production. The four-seed cap-4 screen raised mean cities only **4.25→4.46** and mean net Gold **4.62→6.08**, but lowered mean technologies **10.38→10.25** and Civics **8.00→7.88**; six of 10 Standard seeds had not yet been audited.

The first full Standard 10-seed audit of this rule gave **4.516 cities**, **10.734 technologies**, **7.585 civics**, **5.670 net Gold**, and **3.483 population-2+ cities** per major; 47/60 had at least three population-2+ cities, while only 47/60 reached seven Civics. Compared with the Builder-guard baseline, the gain was small: cities 4.435→4.516, positive-Gold majors 56/60 both, and population coverage 44/60→47/60, with a regression from 54/60 to 47/60 at seven Civics. The route-progress and action-coverage rates stayed high, but results did not meet the Civic gate.

Added protection for Monument, Amphitheater, Broadcast Center, and Theater Square production, then reran the full 10-seed Standard profile. This restored Civic coverage to **54/60** and held the Civic median at 7, but the remaining gains were small: cities **4.435→4.485**, net Gold **5.031→5.127**, mean population-2+ cities **3.333→3.450**, and majors with at least three population-2+ cities **44/60→46/60**. Technology and camp metrics were essentially unchanged. Mean runtime rose **178.5→246.9 seconds (+38.3%)**, over the 25% limit. Both versions of queue reprioritization are rejected and have been removed from code; the normal Settler planner and its original path-search limit remain active.

### Rejected city-scaled Builder target

Tested raising the Builder commitment target from one (two for a religious civilization) to approximately one per three cities, capped at four. The paired four-seed sample (12345, 34567, 67890, 10123) changed mean cities from **4.25 to 4.34**, technologies from **10.38 to 10.39**, civics from **8.00 to 7.96**, net Gold from **4.62 to 4.15**, and population-2+ cities from **3.46 to 3.42**. Majors with at least three population-2+ cities declined from 19/24 to 18/24. Unit-action coverage remained approximately 99.2%, with zero repeated no-op orders. The slight city-count gain came from seed 34567; the other three had no city-count change. This target also allowed up to five Builder queues at turn 100 in a single civilization and showed no repeatable gain, so the rule was rejected. The fixed one/two target remains active.

### Religion victory-goal selection: current 10-seed paired audit

Raised the pre-religion base score from 1 to 4 while keeping the civilization-identity bonus at 5. Before this change, the identity bonus could not beat the generic Science score, so religion-focused civilizations never selected a Religion victory plan in the audited initial state. Re-ran the same Standard Prince 6+6, 100-turn seeds against the saved Builder-guard baseline.

- Religion-focused plans changed for 10 civ/seed pairs: Byzantium (34567, 90123), Georgia (45678, 10123), Mali (56789, 89012), India (78901, 10123), and Ethiopia (90123, 10123). This makes the plan choice reflect civilization identity where those civilizations appeared.
- Across all 60 majors, mean cities changed **4.435→4.484**; the count with at least four cities remained **44/60**. Mean technologies changed 10.835→10.751, Civics 7.717→7.700, net Gold 5.031→4.998, and population-2+ cities 3.333→3.316. Their medians, the counts reaching the 8-tech/7-civic marks, positive-Gold coverage, and the count with at least three population-2+ cities remained unchanged (the latter was **44/60** in both versions). No expansion, research, Civic, or economy gate changed status.
- In the 10 targeted civ/seed pairs, city Faith rose in Byzantium on 34567 (1.1→5.0), India on 78901 (2.2→3.2), Georgia on 10123 (2.2→5.5), and Ethiopia on 10123 (5.3→7.4). Four pairs had no Faith change; Ethiopia on 90123 fell slightly (2.2→2.1), and India on 10123 fell (2.2→1.1). Georgia on 45678 and Byzantium on 90123 had no city Faith at turn 100 despite choosing Religion. Goal selection is improved, but execution of a faith strategy is still inconsistent and needs a separate production/founding audit.
- Camp response was **62/86** windows versus 60/87; unit-action coverage was **11,788/11,844 (99.5%)** versus 11,847/11,909 (99.5%), with zero repeated no-op orders in both. Mean runtime was **182.5s** versus **178.5s** (+2.2%).

Keep the score change as a narrow identity/planning correction, not as evidence that Religion victory behavior is complete. The 10-seed Standard profile still fails expansion (4.48 mean cities; 44/60 reach four), Civic median (7 vs 9 target), and population coverage (44/60 vs 48/60 target). The military and diplomacy completion profiles remain separate requirements. No claim of Civ VI-equivalent AI is made.

### Rejected early Religion production priorities; Holy Site completion rule

Added end-state religion diagnostics to the benchmark: Pantheon, whether the civ founded a Religion, Prophet points, Holy Sites built/queued, Shrine count, and Faith income. The 10123 snapshot exposed Georgia at 62.4 Prophet points and Ethiopia at 24.3, each with two Holy Sites but no Shrine and no Religion. Corrected the production condition so Shrine completion is not blocked merely because the empire has already met its Holy Site commitment target.

Several attempts to move Holy Site/Shrine work ahead of Settlers were screened and rejected as default priorities. On seed 10123, immediate one-Holy-Site priority helped Georgia and Ethiopia found Religions, but the six-major mean fell from 5.17 to 4.67 cities and the number of positive-Gold majors from 4 to 3; immediate two-site priority fell further to 4.50 cities. Waiting until three or four cities preserved more expansion but did not produce additional Religions by turn 100 on the paired 45678/10123 screen. Prioritizing Shrine ahead of Settlers after a Holy Site also had no repeatable faith/founding gain and reduced some city/economy metrics on 10123. These priority overrides were removed. The existing two-site Religion commitment and normal Settler order remain; the Shrine completion rule is retained as a production-logic correction. The Religion score and the 10-seed paired results above remain the accepted change.

### Adjacent-only Settler guard trial (2026-12-06)

Tested narrowing the guard trigger from a visible Barbarian within two tiles of a Settler to one adjacent to the Settler. The intent was to avoid diverting field units for a threat that is not yet immediate. TypeScript and production build passed for the trial.

On the paired Standard seeds 12345, 78901, and 23456, adjacent-only guard averaged **4.28 cities per major**, compared with **4.45** with no guard. Positive-Gold majors were **18/18 vs 17/18**; majors with three population-2+ cities were **10/18 in both**. Camp response was **17/22 (77.3%) vs 16/23 (69.6%)**, and unit-action coverage was **3,489/3,505 (99.5%) vs 3,505/3,560 (98.5%)**. The camp and action rates improve, but this small Standard sample shows a city-mean regression and does not establish an expansion benefit.

On the paired military seeds 34567, 67890, and 10123, adjacent-only guard cleared or approached **25/31 (80.6%)** eligible camp windows, recorded **2,683/2,686 (99.9%)** unit actions, and all **3/3** eligible stress wars either made objective progress or reassessed into peace. No stress case captured a city. These three seeds did not cover the Settler-loss case that distinguishes the two trigger radii.

Added explicit Settler-loss totals to expansion diagnostics and corrected the found-city exclusion to require a new city at the Settler's exact tile. On guarded seed 78901 with the adjacent-only trigger, Kongo lost one Settler to capture by Barbarians; no other major lost one. The earlier two-tile guard run on this seed kept that Settler alive and Kongo founded a fourth city. I therefore rejected the adjacent-only trigger and restored the two-tile guard.

The full 10-seed Standard result recorded below uses the restored two-tile trigger: mean **4.50 cities per major**, **46/60 (76.7%)** reached four cities, Civic median was **7**, and **45/60 (75.0%)** had three population-2+ cities. Research median was **11** and positive net Gold was **54/60 (90.0%)**. A later three-seed screen tested a path-aware trigger; its wider confirmation is still pending.

### Rejected path-aware Settler defense (2026-12-06)

Changed the existing Barbarian response to guard only when a visible Barbarian has a legal path and enough movement to reach a nearby Settler next turn. On the full Standard 10-seed profile, city mean changed **4.50→4.52**, but majors reaching four cities fell **46/60→45/60** and majors with three population-2+ cities fell **45/60→43/60**. Technology and Civic medians stayed at 11 and 7; positive-Gold majors rose **54→55**. Camp response rose **59/86 (68.6%)→62/85 (72.9%)**, while Settler route progress slipped **149/150→148/150** and unit-action coverage changed **11,861/11,873→11,854/11,876**. No-op orders were zero in both versions.

The three paired seeds with loss diagnostics had **4 Settlers captured in both versions**. The path-aware version saved one on seed 23456 but had one additional capture on seed 34567; seed 12345 was unchanged. It also recorded captures on seeds 56789 and 78901, with no complete loss baseline for those two. The wider result does not demonstrate safer Settler behavior and has mixed expansion/population effects, so the path-aware condition was removed and the two-tile guard restored.

A follow-up movement restriction made Settlers stop before any visible Barbarian-reachable tile. On seed 12345, it did not prevent the captured Settler and reduced city mean **4.17→3.83**, net Gold **5.93→5.37**, and unit-action coverage **1,030/1,031→918/955**. That restriction was also removed; ordinary Settler path movement remains active.

### Rejected combat-first unit order (2026-12-06)

Tested processing every military unit before every civilian. Across the paired Standard seeds 12345, 23456, and 34567, it reduced Settler captures **4→3** and raised mean cities **4.33→4.45** and camp response **19/29→21/30**. The tradeoff was lower mean net Gold **5.21→4.62**, fewer population-2+ cities **3.11→3.00**, fewer majors with three such cities **12→10**, and a small unit-action coverage change **3,529/3,531→3,378/3,381**. Seed 23456's lost Settler was saved, but the overall three-seed profile does not show a broad, stable gain. The global reorder was removed.

A narrower follow-up promoted only military units near a Settler threatened by a visible Barbarian. On the first two paired seeds, it reproduced baseline metrics exactly, including the Settler capture on 23456; the remaining seed was stopped because the targeted condition had no effect on the case it was meant to fix. This ordering was removed as well. Combat units retain the existing state-array order.

### Rejected AI Culture-focus heuristic (2026-12-06)

Tested assigning one mature city to Culture focus when the AI had at least two fewer Civics than technologies, provided the city could retain at least 80% of its Production and keep positive food surplus. The paired seed 34567 result had the same five cities and 10.83 technologies with or without the focus. The focused run ended at 8.17 Civics and 4.33 net Gold; the no-focus rerun ended at 8.33 Civics and 4.68 net Gold. Both versions had five majors with at least three population-2+ cities. At turn 100, no culture-focused city remained in seeds 12345 and 23456, and one remained in seed 34567. This did not improve culture progression and slightly worsened the paired Civic and Gold snapshots, so the heuristic was removed.

### Diplomacy resource-need cache (2026-12-06)

`aiDiplomacy` was rebuilding each met civilization's resource-need list for every counterpart. Amenity needs recalculate city stats, so the same AI's cities were rescored repeatedly within one diplomacy turn. Added a turn-local cache and invalidate both trade partners after a completed transfer, ensuring later counterpart checks see changed Luxury coverage or Strategic stock/access.

The Basic AI-to-AI resource fixture, multi-need fixture, and human-buyer accepted-offer fixture passed. The initial paired three-seed Standard run had identical outcomes and a 36.3% mean runtime reduction; this was then expanded to the complete ten-seed Standard profile (seeds 12345, 23456, 34567, 45678, 56789, 67890, 78901, 89012, 90123, and 10123).

Across all ten paired seeds, each major's full end-state object, all gameplay averages, trade-evaluation counts, completed/active deals, and deal directions matched the pre-cache baseline exactly. Six natural resource trades completed across the games; there were **zero** transfer failures. Mean runtime fell from **251.1s to 179.0s (-28.7%)**, and median runtime from **252.2s to 172.7s**. The full current Standard gates remain unchanged: mean **4.50 cities**, **46/60** majors with at least four cities, technology median **11**, Civic median **7**, **54/60** positive net Gold, and **45/60** with at least three population-2+ cities. Thus the cache clears the runtime stability threshold while preserving behavior; expansion, Civic median, and population coverage still fail their gates.

### Rejected Settler production-focus heuristic (2026-12-06)

Tested switching a city to Production focus while it had a Settler queued, if the switch increased Production and left positive Food surplus. The intent was to shorten queued Settler completion after end states showed several empires with multiple active Settler queues but too few founded cities. The change was removed after paired Standard Prince runs on seeds 12345 and 23456 showed no city-count improvement. City averages were identical on both seeds. For 12345, technologies and population-2+ cities were unchanged, Civics improved by 0.17 and net Gold by 0.85, while camp response fell from 6/10 to 5/10 and Settler-path windows from 14/14 to 13/13; runtime rose 6.6%. For 23456, the focus run had one fewer technology, 0.33 fewer population-2+ cities, 0.70 lower net Gold, and 12/12 Settler-path progress versus 17/17; runtime rose 13.8%. The attempted 89012 run exited without writing a benchmark result and is excluded. The screen therefore provides no repeatable expansion gain and has mixed economy/research/combat side effects, so the heuristic is not retained. The full ten-seed expansion, Civic, and population gates remain open.

### Rejected Settler production-city threshold (2026-12-06)

Tested allowing only cities at 80% or more of the empire's top city Production to start a Settler queue. This targets the observed turn-100 backlog, where some Settlers were in cities producing only 1–4 Production per turn. On paired Standard Prince seeds 12345 and 23456, the threshold reduced mean cities from **4.17 to 3.83** and **3.83 to 3.67**, respectively. Net Gold fell **5.93→5.58** and **5.65→4.62**; population-2+ cities fell from **3.00→3.00** and **2.83→2.67**. Seed 23456's technology count fell 11.33→11.00, while Civic count rose 7.17→7.33. Runtime increased from **140.8s to 202.1s (+43.5%)** and **137.5s to 211.9s (+54.1%)**. The third planned seed was stopped after the same city-count regression appeared twice with large runtime regressions. The threshold was removed. Queued Settlers in low-output cities are a real end-state symptom, but suppressing those queues did not improve completed expansion or overall performance; the next iteration needs to improve effective Settler throughput without excluding production capacity.

### Rejected two-Settler pipeline cap screen (2026-12-06)

Tested lowering the maximum simultaneous Settler commitments from four to two, to see whether fewer queues would free city production for Monuments and improve culture. This was a three-seed screen on Prince Standard, four majors, no city-states, turn 100 (seeds 12345, 23456, 34567); it is diagnostic evidence, not one of the acceptance profiles. Paired means changed from **4.33 to 4.25 cities**, **10.50 to 10.50 technologies**, **7.58 to 7.50 Civics**, **5.27 to 4.72 net Gold**, and **3.58 to 3.58 population-2+ cities**. Camp response was unchanged at **24/29**. Settler-path progress remained **27/27** in both versions. Unit-action coverage was 2,492/2,497 versus 2,418/2,421. By seed, city means changed 4.75→4.50, 4.50→4.50, and 3.75→3.75; Civic means changed 8.00→7.75, 7.00→7.25, and 7.75→7.50. The cap did not yield a repeatable Civic gain and reduced the aggregate city, Gold, and action results, so it was reverted. The standard four-commitment maximum remains active.

### Current-code military 10-seed re-audit (2026-12-06)

Re-ran the existing military acceptance profile on seeds 45678, 56789, 23456, 34567, 67890, 78901, 89012, 90123, 10123, and 11234 using Prince Standard, 4 majors, no city-states, 100 turns, and the synthetic force-advantage war fixture. Mean runtime was **75.5s per seed**.

- Camp response: **76/95 (80.0%)**, above the 75% target. Unit-action proxy: **8,671/8,680 (99.9%)**, with zero repeated no-op orders.
- Eight seeds had an eligible synthetic 1.25x force-advantage war; **8/8** met the existing damage/occupation/capture-or-peace-reassessment rule. Two seeds had no eligible stress pair. **No synthetic war captured a city (0/8)**; the stress test therefore still does not verify conquest or sustained siege behavior.
- At turn 100, 6 of 40 major civilizations were still at war. This is a snapshot of natural diplomacy, not enough evidence to validate war selection or settlement quality.
- The no-city-state military profile averaged **4.55 cities**, **10.70 technologies**, **7.675 Civics**, **4.164 net Gold**, and **3.30 population-2+ cities** per major. These are diagnostic, not substitutes for the 6+6 Standard empire gates.

The current run clears camp response and the benchmark's unit-action proxy. The broader AI goal remains incomplete: the Standard profile's expansion, Civic median, and population thresholds still fail; natural diplomacy and reliable city conquest are not established. Added per-turn stress-war front telemetry to capture war status, target-city HP/defenses, attacker-unit positions, distance, and legal approach paths. This telemetry does not change gameplay; it will guide the next campaign/occupation iteration.

### War-front trace diagnosis (seed 67890)

The new 10-turn trace shows why the stress profile's damage gate can pass without siege progress. Rome began its synthetic war against Sumeria at a 2.0 total-strength ratio; the two target cities had 200 City HP and no outer defenses. Rome had only 60 field strength against Sumeria's 40 at the first sample. Over the next turns, defender strength rose to 70 while Rome lost units; by war turn 6, Rome was at 40 versus Sumeria's 50, below the peace rule's 0.9 losing threshold. The AI then correctly reassessed and made peace. Only one or two Roman units were within three tiles of a target city at any sample; their paths to adjacent tiles were valid. One Warrior reduced a city from 200 to 196 HP, after which it healed back to 200. The reported 174 HP of damage was primarily against field units, not the cities. This points to poor force concentration/attrition before siege rather than a pathfinding or wall-damage defect in this case. It also shows that 1.25x aggregate force alone is not a sufficient setup for an AI conquest test. A future campaign screen must track force concentration, losses, city damage, and capture separately; damage to field units alone should not be presented as conquest competence.

### Rejected predicted-lethal attack guard (2026-12-07)

Tested skipping attacks predicted to kill the attacking unit without finishing its target. The first version applied to all combat and caused a clear seed-67890 expansion regression (4.50→3.50 cities by turn 100); this was likely also changing Barbarian defense. Narrowed the rule to attacks against owners with whom the unit's civilization is already at war, then paired three 4-major, no-city-state, Prince Standard turn-100 seeds (67890, 34567, 56789) against the current military baseline.

- Mean cities changed **4.50→4.33**, technologies **11.17→11.17**, Civics **7.83→7.92**, net Gold **4.05→3.55**, and population-2+ cities **3.08→2.92**.
- Camp response fell from **33/40 (82.5%)** to **26/42 (61.9%)**, below the acceptance gate. Unit-action coverage stayed near 100% (2,783/2,785 vs 2,677/2,678), with no repeated no-op orders.
- Neither version captured a city in the three stress cases. Candidate stress damage was lower overall (baseline 325 total HP; candidate 203, one case had no damage before peace), and none of the candidate cases put an attacker within two tiles of a target city.

The predicted-lethal guard was removed. Avoiding expected losses alone does not create a viable siege and its multi-seed side effects are unacceptable. The next war iteration should address force concentration/war readiness and track city damage and capture directly, rather than suppressing individual attacks without a campaign plan.

### War-rally hypothesis screen (2026-12-07)

Prototyped gathering field units near an enemy city before an AI-initiated war. The ordinary Prince Standard, four-major, no-city-state, turn-100 runs on seeds 34567, 67890, and 56789 ended with **no natural wars**, so they did not activate or validate the rally behavior. Their mean city counts were **3.75, 4.25, and 4.75**; all 3,699 observed eligible unit actions completed, with no repeated no-op orders. Runtime ranged from **68.9s to 90.1s**. A synthetic stress-war fixture also bypasses the pre-war state by declaring war directly, so it cannot validate this hypothesis.

### Front-readiness gate follow-up (2026-12-07)

Kept a narrower rule: if an otherwise eligible AI war lacks at least three military units (or all units for armies smaller than three) within four hexes of the target's capital, store that war intent for at most 12 turns. The AI continues its normal unit jobs during this time; it does **not** move units to rally. It declares only if the proximity gate is met and the existing live military-strength advantage still holds. The deterministic `war-rally-stress` fixture marks a hostile, force-advantaged pair and records front strength, distance, target-city HP, and declaration timing without forcing war immediately. It excludes pairs already fighting another civilization and sets the selected pair's attitude to -100 so AI friendship does not cancel the scenario.

- Seed 67890, four majors/no City-States, Prince Standard: the selected Rome–Sumeria pair's weighted strength ratio fell **2.0→1.14** during the preparation window. Four units eventually came within four hexes, but the AI did not declare because it no longer had its required strength advantage. The intent expired after 12 turns. This avoids forcing a war after its favorable odds disappear.
- Seed 45678, same setup: Rome–Persia reached three nearby units and declared after **5 turns**. During the following six war turns, the target city fell to **172 HP** before peace; it was not captured. In the baseline immediate-war fixture, the ten-turn result had **22 HP of field-unit damage**, one attacker within two tiles, and peace, with no reported city damage. This is a promising tactical difference but is only one comparable pair.
- The unrestricted unit-moving rally version was removed after its two-seed 100-turn screen fell to **14/22 (63.6%)** camp response, below the 75% gate. Adding a camp-priority filter raised one rerun pair to **16/20 (80%)**, but that small pair is inconclusive and the intervention still redirects units. The no-redirection readiness version on seed 45678 ended at **4.75 cities, 10.50 technologies, 7.75 Civics, 3.50 net Gold**, and camp response **3/3**. Versus baseline on the same seed, cities were 4.25→4.75, technologies 10.50→10.50, Civics 7.75→7.75, Gold 3.97→3.50, population-2+ cities 3.50→3.00, and eligible camp windows 4→3 (100% completion in both runs). That is a mixed, single-seed result, not a pass.

The current proximity gate is retained as a limited, one-seed-tested guard against launching a war with no nearby force and then discovering too late that the odds have collapsed. Active force concentration, consistent campaign progress, conquest, broad seed stability, and the 75% multi-seed camp gate remain unproven. The next experiment must improve siege follow-through without taking defenders away from camp response or weakening expansion.

### Random AI peace offers during an active front (2026-12-07)

Changed the random AI peace path so it cannot fire before war turn 12 and is suppressed while the AI has units within three hexes of an enemy city or has captured a city from that rival. The existing losing-side peace and turn-20 timeout remain in place. Re-ran the three 4-major, no-city-state, Prince Standard, 100-turn stress seeds 45678, 67890, and 56789. All three wars still ended at turns 6–9 with **zero cities captured**; their traces show that the weaker civilization made peace once it crossed the existing losing threshold, so this random-peace guard did not change those outcomes. City/tech/Civic/camp metrics varied slightly against the older re-audit and are not attributed to this condition. The 75% camp gate still passed in this targeted batch (29/35 windows); unit-action coverage was 2,879/2,881 with no repeated no-op orders.

The random-stalemate branch remains a separate, untested case where a stronger side might request peace. At this point AI-to-AI losing-side peace was still direct; the following change replaces that shortcut with evaluated peace terms.

### AI-to-AI peace table negotiation (2026-12-07)

Replaced direct AI–AI peace termination on a losing-side request with a mirrored `PeaceDealTerms` offer. The losing civilization offers up to `warTurns × 10` Gold and, when applicable, returns one non-capital city it captured from the rival. The recipient uses the project's existing peace-deal value estimate to accept or reject; acceptance applies Gold and city transfers through the peace-deal capture path, then ends the war for both sides. Rejected offers clear symmetrically and start a cooldown for the offerer. A war older than 24 turns still has a forced-ceasefire fallback. The human-facing offer/accept path remains separate.

- On the initial three-seed AI–AI stress batch, all three offers were accepted: Persia→Rome **60 Gold** (next turn); Rome→Sumeria **60 Gold** and Portugal→Mapuche **90 Gold** (same AI turn). The peace observer records terms, balances, outcomes, and turn, including same-turn resolutions that turn snapshots cannot see.
- A follow-up added a narrow active-siege check: reject an offer below **150 Gold** with no city concession when at least two recipient units are within three hexes of an offerer's city at **160 HP or less**. On the same seeds, Rome rejected Persia's **60 Gold** offer at turn 55 while Persepolis was damaged and under pressure, then accepted **200 Gold** at turn 69. The other two seed outcomes were unchanged and accepted. The city's defender was not conquered; this verifies bargaining behavior, not conquest.
- The controlled war batch still captured **0/3** cities. The pressured siege lasted longer after the low offer was rejected, but no target city remained within two hexes at the 10-turn fixture boundary. A separate `peace-city-stress` fixture verifies the return-city term below.
- A separate `peace-city-stress` fixture on seed 67890 staged Ur (a non-capital Sumerian city) under Roman ownership before the war. At war turn 6 Rome offered **60 Gold and Ur** back to Sumeria; Sumeria accepted in the same turn. The transaction changed Rome's Gold **241→181**, Sumeria's **203.5→263.5**, and Ur's owner back to Sumeria (civ 1). This verifies the return-city transfer path, but the city was deliberately staged: it was not captured by the AI during this campaign.
- Re-running the same three 100-turn seeds with the siege check retained produced means of **4.67 cities**, **11.17 technologies**, **7.83 Civics**, **4.13 net Gold**, and **3.17 population-2+ cities** per major. Camp response was **27/35 (77.1%)**, above but lower than baseline **29/35 (82.9%)**. Unit-action proxy was **2,825/2,825**, with no repeated no-op orders; baseline was 2,894/2,896. The siege check did not change these aggregate means in this batch.

This establishes that losing AI can submit terms and the other AI can accept them, including Gold and a returned city, without ending war directly. It does not establish rejection/counteroffer behavior, sound war-score valuation, or reliable conquest; actual city capture remains unproven. The three-seed profile clears the camp-response floor narrowly, so broader seed confirmation is required before this is considered stable.

### Threatened Settler retreat and military escort iteration

Added benchmark traces to capture each lost Settler's own movement decision and the nearby military units' positions, movement, attacks, and AI decision reasons. In seed 34567, Byzantium's Settler ended adjacent to a visible Barbarian. A nearby 44-HP Warrior had no legal/attempted attack before the retreat behavior, while a Slinger moved toward the Settler but did not attack. The Settler then was captured. The trace showed adjacency alone did not protect the civilian; the escort formation had to share its tile.

The current candidate makes a threatened Settler retreat to a reachable tile that increases distance from visible Barbarians, lets a wounded nearby defender attack before retreating, and has the nearest available military unit occupy the Settler tile and form a temporary escort. The escort is released when no visible Barbarian remains within two hexes; an escorted Settler may still found a city when the escort reaches a valid site.

Paired three-seed Standard checks (Prince, 6 majors + 6 city-states, 100 turns; 12345, 34567, 56789) show **6→1 Settlers captured**. City mean stayed **4.61**; majors with at least four cities stayed **14/18**. Technology median was **11→11**, Civic median **8→8**, positive Gold **16/18→16/18**, and three population-2+ cities **13/18→14/18**. Camp response was **23/36 (63.9%)→25/45 (55.6%)**, and useful unit-action proxy was **3,447/3,449 (99.9%)→3,392/3,435 (98.7%)**. Runtime averaged **264→251 seconds**. This is a strong reduction in Settler captures with unchanged city mean and better population/GOLD metrics, but camp response and unit-action coverage regressed in the Standard diagnostic; the sample remains below the expansion and population gates.

A later paired 10-seed military profile supersedes that small screen. Settings were Prince, 4 majors, no city-states, 50x30, 100 turns, with `war-stress`; seeds were 45678, 56789, 23456, 34567, 67890, 78901, 89012, 90123, 10123, and 11234. The current adjacent-only escort candidate recorded **66/86 camp windows (76.7%)**, just above the 75% gate; useful unit-action coverage was **9,048/9,048 (100%)**. The staged war stress produced an objective or reassessment in **9/9 eligible seeds**; seed 11234 did not produce an eligible war stress. No city was captured in these stress fixtures, so reliable conquest is still unproven. Mean metrics were 4.47 cities, 10.88 technologies, 7.70 civics, +4.48 net Gold per major, and 3.38 population-2+ cities per major; 37/40 majors had positive net Gold and 29/40 had at least three population-2+ cities. Mean simulation runtime was 107 seconds per seed.

Paired counterfactuals on the same seed list show why the escort condition was narrowed. Disabling Settler escort/redirection recorded **65/88 camps (73.9%)** and **8,967/8,970 useful actions (99.97%)**. The previous two-hex escort candidate recorded **63/88 camps (71.6%)** and **8,791/8,792 useful actions (99.99%)**. The current adjacent-only rule therefore clears the camp-response floor in this particular 10-seed batch, but only by a small margin and with a different opportunity denominator; retain it provisionally and rerun a fresh fixed seed set before treating the result as stable. The campaign profile still averages below the separate city-expansion and civic targets. These results do not establish Civ VI parity.

### Early Drama and Poetry civic-target experiment (2026-12-07)

A fixed paired Standard screen compared the current baseline and a candidate that prioritizes Drama and Poetry before the ninth completed Civic, with one Theater Square commitment for non-culture-goal civilizations and two for culture-goal civilizations. Prince, six majors plus six City-States, 100 turns; seeds 12345, 23456, 34567, 45678, 56789, and 67890. Each run was sequential except a duplicate seed-34567 retry; use the retry's 289-second measurement for runtime comparison because the first candidate run overlapped another process. The remaining candidate seeds were run once.

| Measure (36 major-civilization runs) | Baseline | Candidate |
| --- | ---: | ---: |
| Mean cities per major | 4.31 | 4.53 |
| Mean technologies | 10.61 | 10.86 |
| Mean Civics | 7.72 | 9.72 |
| Median completed Civics | 7 | 9.5 |
| Majors with 9+ Civics | 9/36 (25.0%) | 30/36 (83.3%) |
| Mean population-2+ cities | 3.19 | 3.50 |
| Majors with 3+ population-2+ cities | 24/36 (66.7%) | 29/36 (80.6%) |
| Positive net Gold | 34/36 (94.4%) | 32/36 (88.9%) |
| Settler-path windows progressed | 91/94 (96.8%) | 96/98 (98.0%) |
| Settlers captured or killed | 1 | 1 |
| Unit actions taken / eligible | 7,034/7,084 (99.3%) | 7,139/7,141 (100.0%) |
| Mean simulated runtime per seed | 170.9 s | 233.5 s* |

*The candidate runtime excludes its overlapping first seed-34567 run and uses the sequential retry; it is still 36.6% above baseline and fails the <25% runtime-regression gate. Mean cities remain below the 5.0 target. The strong Civic and population improvements do not compensate for the runtime failure, and Gold-positive coverage regressed by two majors. The campaign screen supports retaining the idea for further tuning, not accepting this implementation. A six-seed sample also does not establish broad stability. A CPU profile of a 20-turn candidate run put the largest sampled application costs in `cityStats` (16.9%), `tileYields` (8.6%), and path/movement work (`findPath` 5.0%, `canEnterTile` 5.5%); these are general hot paths, so the profile alone does not prove this Civic choice caused the slowdown.

The next performance experiment shares the maximum-city-production calculation across the AI's city-production decisions in one planning pass. The result must be compared on the same seed, with unchanged 100-turn gameplay metrics, before treating it as a useful optimization.

The lazy maximum-production cache was then checked on paired seeds 12345, 23456, 34567, 45678, 56789, and 67890. It preserved each seed's Civic, city, tech, Gold, population, camp, Settler, and unit-action results exactly versus the uncached civic candidate. On the first six cached runs, mean runtime was 213.9 seconds against 170.9 seconds baseline (+25.2%), just over the gate. Seed 56789 was repeated once: runtime was 389.0 seconds initially and 262.2 seconds on repeat, with identical end-state metrics; substituting the repeat gives a six-seed mean of 192.7 seconds (+12.8%). This remains runtime-sensitive, but the repeat is closer to the baseline and the other paired cache wins were 12–33%. Keep the cache, record both runtime observations, and confirm with a broader all-ten-seed run before passing the runtime gate.

For the optimized six-seed gameplay sample, the mean city count is 4.53 (still below 5.0); the Civic median is 9.5 (pass), 34/36 majors reach eight technologies (pass), 32/36 retain positive net Gold (pass), 29/36 have three population-2+ cities (pass), and legal unit actions are 7,139/7,141 (99.97%). Settler-path progress is 96/98 (98.0%). Only this standard profile was rerun; the separate crowded-map and military stress profiles still need a full candidate audit. No Civ VI parity claim follows from these project-internal simulations.

### Optimized Civic candidate Standard 10-seed check (2026-12-07)

Using the cached-production code and the full fixed Prince set (12345, 23456, 34567, 45678, 56789, 67890, 78901, 89012, 90123, 10123), the candidate produced mean cities **4.67**, median cities **5**, and 50/60 majors with at least four cities (83.3%). The mean-city target of 5.0 still fails. Technology median was **11** and 56/60 reached eight; Civic median was **9** and all 60 reached seven; 55/60 had positive net Gold; 50/60 had at least three population-2+ cities. Settler progress was 155/159 windows (97.5%) with two total losses. Useful unit actions were 12,190/12,216 (99.8%). The Standard camp diagnostic was 64/92 (69.6%); the separate military profile remains the governing camp-response gate.

Runtime failed decisively: mean candidate time was **262.7 s/seed** against **186.3 s/seed** baseline (+41.0%). Several paired seeds regressed sharply: 56789 211→389 s, 78901 229→422 s, 89012 212→349 s, and 90123 142→263 s. Seed 56789 repeated at 262 s with identical gameplay state, showing meaningful runtime variance but not removing the regression across the full ten-seed sample. Do not accept this Civic candidate yet.

A follow-up variant removes the empire-wide Theater Square placement target while retaining Drama and Poetry as the early Civic goal. This isolates the repeated district-tile search from the Civic path preference and is now being measured on the slow seed 78901.

### No-Theater-target isolation and contemporaneous runtime controls (2026-12-07)

Removed the extra Theater Square target while leaving the early Drama and Poetry Civic preference and production-stat cache. On seed 78901, this preserved all observed game metrics against the Theater-target run while runtime fell **421.7→236.8 s**; the older baseline was 229.2 s, but was not rerun contemporaneously. This suggests the target can be costly on that seed, but it is not a general explanation: on seed 89012, no-Theater runtime was **354.1 s**, close to the target candidate's 349.4 s.

To account for machine-load drift, ran same-session no-Drama controls with the production-stat cache on seeds 89012 and 90123. The no-Drama controls took **312.1 s** and **186.8 s**, while the corresponding no-Theater candidate runs were **354.1 s** and **242.4 s**. The candidate was 13.5% and 29.8% slower respectively; combined mean was **298.3 vs 249.5 s (+19.6%)**. On those same seeds, early Drama improved Civic mean 7.50→9.42 and city mean 4.33→4.59, with one fewer positive-Gold major (12/12→11/12). This is a small, partly time-separated sample; one paired seed exceeds the per-seed 25% line. Keep the no-Theater variant as a candidate and rerun fresh paired batches before passing runtime stability.

### No-Theater candidate crowded-map profile (2026-12-07)

Prince, 4 majors + 4 City-States, 50x30, 70 turns; seeds 23456, 34567, 45678, 56789, 67890. Mean cities were **3.15** (the earlier five-seed baseline was 3.10). Settler path windows progressed **31/33 (93.9%)**, above the 80% gate; useful unit actions were **2,250/2,251 (99.96%)**. Per-seed Settler windows were 6/7, 7/7, 8/9, 5/5, and 5/5. This validates the crowded-map progress gate on its five-seed profile, but does not replace the required full ten-seed confirmation.

### No-Theater candidate military-stress profile (2026-12-07)

Prince, 4 majors, no City-States, 100 turns, `war-stress`; seeds 45678, 56789, 23456, 34567, 67890, 78901, 89012, 90123, 10123, 11234. Camp response was **65/99 (65.7%)**, failing the 75% gate. Useful unit actions were **8,947/8,957 (99.89%)**. The staged war produced objective progress or reassessment in **9/9 eligible seeds**; seed 11234 had no eligible staged war. Mean cities were 4.78, technology 11.10, civics 9.73, net Gold +3.83; 30/40 majors had at least three population-2+ cities. This is worse on camp response than the earlier 66/86 adjacent-only screen; the denominator and opportunity distribution also changed, so investigate rather than infer the Civic goal caused the difference. The immediate candidate change raises the camp-approach radius from 8 to 12 hexes and will be checked against high-opportunity seeds before a wider run.

### Camp targeting counterfactuals (2026-12-07)

Increasing the AI's camp-approach radius from 8 to 12 hexes on seeds 56789, 23456, and 67890 produced **24/37 windows (64.9%)**, versus **29/47 (61.7%)** for the radius-8 candidate; the opportunity counts differ and the small shift was not persuasive. Expanding the camp-threat production radius from 7 to 8 gave **26/43 (60.5%)**, so it was reverted. Choosing among reachable camps by path cost yielded **27/40 (67.5%)**, but raised measured runtime by 40–120% on these runs, reduced cities in seed 23456, and failed one staged war objective. Limiting path evaluation to the three nearest camps kept the same outcomes and did not reduce runtime reliably. Both code changes were reverted. The next camp experiment should address specific failed traces (units repeatedly ending at equal or greater camp distance) without adding one A* search per camp per unit.

### Settler pipeline counterfactual (2026-12-07)

Raised the small-empire Settler commitment ceiling from 4 to 5 and changed the target ratio from one commitment per 1.5 missing cities to one per 1.2, then ran Standard seeds 12345, 23456, and 34567. Mean cities shifted **4.44→4.44** (no net gain); Gold mean fell **6.48→5.92**; Civic mean moved **9.89→9.78**; Settler losses stayed 1. Seed 23456 gained one city, but the other two did not, and all three retained the same number of majors with three population-2+ cities. The broader pipeline was reverted because it adds production pressure without a repeatable city-count gain.

### Camp decision trace (seed 56789)

Added benchmark-only counters for the AI decision reason and selected camp coordinates. With the radius-8 baseline, the run again had **8/17 camp windows**. The four civs recorded 29, 55, 22, and 70 camp-target selections; Mali repeatedly selected camps 19,23 (27 selections) and 20,24 (11), yet finished only 3/8 windows. Across all four civs there were only nine explicit `camp-approach-no-progress` traces. This indicates the units do select and move toward those camps; the remaining failures appear to be route displacement, combat retreat, or insufficient progress within the 15-turn window rather than missing camp selection. Keep the trace counters for subsequent iterations and inspect per-window camp-distance changes before changing force production again.

### Camp-order preemption trace (seed 56789, 2026-12-07)

Added reason logging before the camp branch without changing AI behavior. The seed reproduced **8/17** camp windows and retained 100% useful unit actions. Across all civs the trace recorded **130** moves toward a home city before camp handling, **54** fortifies while retreating, **55** attacks before camp handling, and **10** war-objective movements. This points to defensive withdrawal as the clearest behavior to test next; it does not prove those retreats were strategically wrong. A separate camp-target-memory trial on the same seed improved windows to 11/18 but lowered cities (5.00→4.50) and net Gold (+4.97→+1.22), so it was rejected and reverted.

Raised the active-siege threshold for rejecting small peace offers from city HP 160 to 180, accounting for up to 20 HP of city recovery between combat and offer resolution. On the same 100-turn war-stress seed 45678, the peace events and all reported game metrics were identical: the AI rejected the defender's 60-Gold offer, then accepted a 160-Gold offer after the pressure ended. The rally-stress rerun did not declare a war, so it could not exercise this condition. Since the measured run did not distinguish the thresholds, the change was reverted pending a fixture that resolves an offer with the city specifically between 161 and 180 HP.

Reduced the camp-related retreat threshold to the emergency level only (45 HP), removing the extra withdrawal band from 45–54 HP. On the same seed, camp outcomes were **8/13** and useful actions remained 100%, but mean cities fell **5.00→4.25**, population-2+ cities **4.00→3.75**, and civics **9.50→9.25**. The lower denominator does not establish a better response rate, and there was no increase in successful windows, so this behavior change was reverted. Keep the new decision-reason trace; the next iteration should inspect which specific units retreat and whether they are replaced by another unit before changing this threshold again.

Lowered the supporting-ally health cutoff from 40 to 25 HP while keeping the 45-HP emergency retreat. This did not change camp outcomes on seed 56789 (**8/17** both runs) or mean cities (5.00), but net Gold fell **4.97→4.22**, and useful unit-action counts changed from 919/919 to 902/902. The health-cutoff change was reverted. Retreat-target counts fell slightly for one camp, but did not translate to a benchmark improvement; test targeting and retreat behavior on a broader paired sample before further changes.

### Rejected idle-unit rally movement (seed 45678, 2026-12-07)

Let military units without a nearby camp assignment or an undefended city garrison move toward an accessible staging tile within four hexes of a pending war target. Against a same-seed, same-turn 100-turn control, the candidate did gather and declare war after eight turns, but captured no city and only reduced target HP to 181 in the recorded trace. It also changed mean cities **5.25→4.50**, technologies **11.25→10.75**, net Gold **5.53→3.38**, population-2+ cities **4.25→3.50**, Settler captures **1→4**, and useful action counts **1,134/1,137→1,138/1,139**. Camp windows were too few to compare (2/2→1/1). The single-seed rally gain does not justify the severe empire and Settler regressions; the movement rule and staging helper were removed. Future war preparation must protect civilian routes and camp response, or use a controlled campaign fixture that tests actual conquest before redirecting idle units.

### Rejected persistent camp-target trial (2026-12-07)

Added per-unit memory for the selected camp, retaining it while the camp remained within eight hexes and had a legal path. On seed 56789, the response count changed from **8/17 to 11/18**, but mean cities fell **5.00→4.50**, net Gold **+4.97→+1.22**, and cities with population 2+ **4.00→3.50**; technologies and civics were unchanged. Useful unit actions were 100% in both runs. This one-seed result does not isolate a reliable response gain and carries a clear economy/expansion regression, so the memory field and behavior were reverted. The next camp trial should identify which higher-priority orders displace individual units before increasing their commitment to camps.

### Domination-only conquest trials (2026-12-07)

Ran Prince AI-vs-AI matches with only Domination enabled, two majors, no City-States, a 32x22 Pangaea map, Online speed, and a 250-turn game limit. Aztec vs Mongolia ended with an Aztec Domination victory on turn **140** (seed **24680**), **154** (seed **13579**), and **135** (seed **97531**). A different aggressive pairing, Zulu vs Macedon, ended with a Zulu Domination victory on turn **140** (seed **24680**). In all four games the winner captured the opponent's original capital. These are successful controlled conquest outcomes, not yet a broad win-rate estimate or evidence of Civ VI-equivalent planning; the wider AI gates remain open.

The tested behavior lets a Domination-focused AI declare once it has at least three land military units rather than waiting for its force to reach a pre-war staging ring; it lowers the global strength threshold after that readiness check, focuses its field units on an enemy original capital, prioritizes a legal city strike over nearby civilian targets, rejects small peace deals that leave any original capital uncaptured, keeps a larger siege share in production, and avoids withdrawing very weak units from an active capital front. The code also fixes melee attack movement budgeting so an assault unit preserves one movement point when the approach step allows it, but spends its full allowance when rough terrain would otherwise make it stall. Seed 24680 predates the movement-budget adjustment; seeds 13579 and 97531 were run after it.

The next check is varied map layouts and additional aggressive-civilization pairings. Do not treat these four wins as passing the general military or AI completion gates.

### Domination distance and Continents invasion follow-up (2026-12-07)

A 180-turn Prince/Online Aztec–Zulu Continents control (seed **314159**) met at turn 101 but never declared war. Their original capitals were 19 hexes apart, exactly the previous exclusive engagement cutoff (`distance < 19`), so the Domination goal silently excluded that opponent. The Domination range now covers the full map; other AI goals keep their local-war cutoff. On the same seed and map, the AIs declared war at first contact and Zulu won on turn **167** by capturing the Aztec capital. The pre-siege-ring candidate had not won by turn 180; the follow-up added stable, reserved perimeter targets for assault units. This paired result supports the change, but one capture does not establish broad naval-invasion reliability. The siege-state telemetry was still false at sampled 10-turn checkpoints before the capture, so no claim is made that every Civ VI siege rule was exercised.

The first perimeter-target trial on Zulu–Macedon seed **271828** produced repeated heavy-chariot retargeting. The cause was assigning a new nearest open ring hex each turn, with no reserved target. Reworked the behavior to keep one target per unit, reserve targets held by other units, and leave perimeter occupants in position. Re-running the same seed ended in a Zulu Domination victory on turn **63**, with one original capital captured; the trace showed only a few ring moves before conquest rather than the earlier repeated per-turn wandering. This is a much closer-start Continents case than seed 314159 and should be treated as a separate test rather than an equivalent invasion trial.

### Rejected global-capital focus and four-major replay (2026-12-07)

A follow-up made all units use one empire-wide capital target. Aztec–Mongolia Pangaea seed **24680** won on turn **85**, but the same-seed four-major Pangaea stress did not win by turn 180 and captured only two capitals; units changed theaters as the target moved. Reverted the global target. The siege-perimeter behavior is now reserved for distant capitals (more than 14 hexes from the AI's home capital), while close campaigns retain direct capital assaults. Re-running the original four-major Pangaea seed **112233** with this behavior produced a Zulu Domination victory on turn **140**, capturing all three opponents' original capitals. This reproduces the earlier four-major win, but remains one stress seed rather than a broad multi-front pass.

### Four-major Domination stress match (2026-12-07)

Ran Aztec, Mongolia, Zulu, and Macedon with Domination as the only enabled victory, Prince difficulty, Online speed, 32x22 Pangaea, and seed **112233**. Zulu won on turn **140**, capturing all three opponent original capitals. The match also exposes a large snowball: Zulu finished with 17 cities while the other three had 4, 2, and 8. This establishes that the Domination victory condition can resolve in a four-major multiwar game, but one Pangaea seed with a highly dominant winner is not evidence of balanced or robust multi-front behavior. A naval/Continents run and more seeds remain necessary.

Replayed the same four-major profile after adding the coastal-capital naval-production commitment. Macedon won on turn **145**, capturing the other three original capitals. It built a large force (18 cities and 8 Bombards at the end), so this confirms the feature change did not prevent the existing four-major Domination stress from resolving; it does not establish balanced AI behavior or economy quality.

### Failed long-range Continents replay and ranged firing-position fix (2026-12-07)

Aztec–Zulu Continents, seed **314159**, Prince/Online, Domination only, 32x22, was extended to turn 250 after widening the Domination war duration and adding naval units to the perimeter logic. The match still captured **0 original capitals**. At turn 250 Aztec owned 14 cities, including several former Zulu cities, but both original capitals remained owned by their founders; the city at Ulundi had recovered to 199/200 HP, and the siege indicator was false at the sampled checkpoints. The war repeatedly paused and restarted, so the enlarged war timeout alone did not fix invasion execution.

Inspection found that ranged siege movement selected the nearest hex in geometric range without checking line of sight. That can send artillery to a position from which it still cannot attack, then move it again on a later turn. `moveRangedToAttackRange` now prefers reachable firing hexes from which a hypothetical stationary shot passes the same city-attack legality checks, including visibility and line of sight. The same-seed 180-turn replay still captured **0 original capitals**: Ulundi was at 177 HP at turn 151, recovered, and ended at 191 HP; siege remained false at sampled checkpoints. The fix can find attackable positions but did not close the siege ring or make the campaign win.

Added ring telemetry for all six adjacent hexes, showing terrain domain, occupants, impassable terrain, and hostile Zone of Control. At turn 151, Aztec had one Pikeman on Ulundi's land ring, while the sea ring still contained a Zulu Quadrireme and an uncovered water hex; the remaining land slots were also not secured. The 180-turn result had no Aztec naval unit. Added a capped naval-production commitment (up to two ships) while a Domination AI is at war with a coastal original capital. On the same seed/settings, the paired 180-turn rerun ended earlier with **Zulu Domination victory on turn 160**, after capturing the Aztec original capital. The winner had a land assault force at the Aztec capital; the run also showed naval units in the Zulu roster. This is a promising same-seed outcome, but one win does not establish that naval production caused the capture or that multi-seed invasion is reliable. Next, replay with another aggressive pair/seed and inspect whether the naval units actually reach and clear the target's sea ring.

The varied aggressive pairing Zulu–Macedon on Continents, seed **271828**, also ended in a Zulu Domination victory on turn **61** (one original capital captured). Their capitals were only four hexes apart, so this checks a short-front campaign, not transoceanic invasion. Before the naval-production adjustment, the same civ pair and seed had won on turn 63; this is a small timing change, not evidence that naval production caused the win. The long-front Aztec–Zulu seed and additional separated-capital seeds remain the relevant checks for invasion logistics.

Aztec–Mongolia on Continents, seed **13579**, ended in a Mongolia Domination victory on turn **80**, capturing Aztec's original capital. The capitals were eight hexes apart and the campaign included a siege force of Catapults, Heavy Chariots, and Archers. This adds a second aggressive pairing and another map seed with a resolved Domination win; it is still a small controlled sample, not a general win-rate pass.

Aztec–Mongolia on Continents, seed **24680**, placed the capitals **17 hexes apart**. They met at turn 91, went to war by turn 101, and Aztec captured Mongolia's original capital for a Domination victory on turn **171**. At turn 171 the winning force included a Privateer, four Bombards, five Musketmen, and supporting units; the original-capital ring telemetry showed the push build up over multiple checkpoints rather than an immediate capture. This is a successful long-distance Continents campaign, but only the second separated-capital seed with this result; continue paired seed coverage before calling invasion reliable.

Scythia–Zulu on Continents, seed **54321**, placed the capitals **23 hexes apart**. They met around turn 108; Scythia captured the Zulu original capital and won Domination on turn **159**. Its final invasion force included eight Trebuchets, five Field Cannons, four Pike and Shots, and naval units (Galley, Caravel, Privateer). This is another separated-capital win on the current candidate, not a full reliability profile by itself.

### Crowded-map Settler 10-seed run (2026-12-07)

Ran the candidate before the later Science-identity audit and Monument-before-Campus production-order change at Prince, 4 major civilizations + 4 city-states, 50x30, turn 70, on seeds **12345, 23456, 34567, 45678, 56789, 67890, 78901, 89012, 90123, and 10123**. All 40 majors survived. Of 60 observed Settler windows, all 60 had a legal reachable target (100% target-acquisition coverage); **58/60 (96.7%)** founded a city or made measurable route progress within 12 turns, passing the crowded-map path threshold. Useful unit actions were **4,674/4,677 (99.94%)**, with zero repeated no-op orders. The 40 majors averaged **3.02 cities**, **6.30 technologies**, **5.22 civics**, and **2.15 population-2+ cities** at turn 70; all 40 had positive net Gold. No game ended in victory before the turn cap, as expected for this short diagnostic profile. Per-seed Settler progress was 6/6, 6/7, 5/5, 8/8, 5/5, 7/7, 6/6, 6/6, 5/5, and 4/5. Mean runtime was about **45 seconds per seed**.

This run supports reliable target acquisition and Settler route progress for that code state, but it does not pass the separate Standard expansion/economy gates or the military camp-response gate. Rerun the crowded profile after the latest production-order change before treating it as the current measurement. The Standard rerun for the 12-tech path candidate is recorded below; the separate 10-seed military profile remains open.

### Paired Standard technology-path threshold screen (2026-12-07)

Compared the same 6-major + 6-city-state Prince/Standard seeds (**12345, 23456, 34567**) at turn 100. The candidate delays reasserting Science/Culture/Religion technology routes from 8 completed technologies to 12; the civs selected the same victory plans in both runs. Across 18 majors, technology median rose **9→10.5** and mean rose **8.61→9.78**, but the count reaching 8 technologies fell **14/18→13/18 (77.8%→72.2%)**, still below the 80% target. Civic median remained **8**; mean cities moved **4.11→4.17**, positive net Gold remained **17/18**, and three population-2+ cities changed **12/18→11/18**. Settler windows progressed **59/66→61/66**. Useful unit actions were **3,610/3,615→3,647/3,653**, with no repeated no-op orders. Total runtime changed from **573 to 660 seconds** (+15.2%), within the documented 25% ceiling for this screen. No match ended in victory by turn 100.

This paired screen supports keeping the 12-tech threshold only as a provisional Science-path candidate: it improved the median and mean technology count, but lowered the share reaching 8 techs and did not pass the research, civic, expansion, or population gates. The full 10-seed result below is the controlling assessment.

Completed the 10-seed Standard profile with the 12-tech threshold, corrected Science identity weights, and Campus prioritized before Monument: Prince, 6 majors + 6 city-states, Standard speed, turn 100, same fixed seed set. One major was eliminated; the other 59 survived, and no game produced a victory by turn 100. Across survivors, mean cities were **4.47** (median 5), with **43/59 (72.9%)** at 4+ cities; technology median was **11**, with **46/59 (78.0%)** reaching 8; civic median was **8**, with **49/59 (83.1%)** reaching 7. Positive net Gold was **55/59 (93.2%)**, while only **42/59 (71.2%)** had three population-2+ cities. Settler target coverage was **190/198 (96.0%)** and **177/190 (93.2%)** eligible 12-turn windows progressed. Useful unit actions were **11,997/12,010 (99.9%)**, with zero repeated no-op orders. The standard-profile camp diagnostic was **46/85 (54.1%)** and is not a substitute for the separate military profile. Mean runtime was **200 seconds per seed**.

This full run passes the research median, Civic coverage, Gold, Settler coverage/progress, and unit-action checks, but fails mean and distribution of city count, the 80% technology-coverage gate by two majors, civic median, and the population-2+ city target. Compared with the prior 10-seed cached-production record (4.67 mean cities, Civic median 9, 50/60 with three population-2+ cities), growth and civic output regressed. The low Civic result is concentrated among Science-goal civs (median 7 across the paired 3-seed screen), where the candidate queued Campuses ahead of Monuments. A Monument-first production trial was completed across the same 10 seeds and did not produce a consistent improvement; see the paired result below. The code has been returned to Campus-first ordering.

### Monument-before-Campus paired screen (2026-12-07)

Moved the Science city's first Monument ahead of its first Campus, leaving Settler commitments and later Campus construction intact. On the same three Standard seeds, city mean changed **4.17→4.41**, technology median **10.5→11** (mean **9.78→9.65**), and Civic median stayed **8** while Civic mean moved **7.83→8.00**. Science-goal civs' Civic mean improved **7.45→7.55**, but their median remained 7. The number with 8+ technologies was unchanged at **13/18**; those with at least 3 population-2+ cities remained **11/18**, and positive net Gold remained **17/18**. Settler progress was **61/66→60/66**; useful actions were **3,647/3,653→3,653/3,660**, with no repeated no-op orders. Runtime changed **660→710 seconds** (+7.4%).

Completed the remaining seven seeds for this same-code paired profile. Across all 59 surviving majors, Campus-first versus Monument-first produced mean cities **4.47→4.44**, technology median **11→11** (mean **9.88→9.69**), Civic median **8→8** (mean **7.80→7.83**), and 8+ technologies **46/59→46/59**. Civic coverage at 7+ changed **49/59→50/59** and positive net Gold **55/59→57/59**, while 3+ population-2 cities remained **42/59**. Settler progress changed **177/190→173/189**; unit actions were **11,997/12,010→12,056/12,071**, with zero repeated no-op orders. Camp diagnostics changed **46/85→48/84**. Mean runtime changed **200→208 seconds per seed** (+4%). Neither version won by turn 100. Across most individual seeds the Monument-first candidate slightly reduced completed technologies and produced no change in the main Civic median or city gates. **Rejected:** restored Campus-first priority; continue seeking improvements that raise Civic progress without delaying Science production or Settler expansion.

### Early victory-Civic path threshold screen (2026-12-07)

The full Standard output showed all **33/33** surviving Science-goal civs targeting Space Race at turn 100, while no civilization used Meritocracy. This candidate keeps the existing Drama and Poetry preference before Civic 9, then chooses the shortest available Civic until 12 completed Civics before reasserting the victory Civic route. On the first three paired seeds, Civic median changed **8→9** and mean **7.94→9.12**; civilizations with 9+ Civics increased **4/18→12/18**, and those with 7+ increased **15/18→17/18**. The remaining seven seeds completed. Across all ten paired seeds, one major was eliminated in each profile. Completed Civics rose from mean **7.80 / median 8** to **8.95 / median 9**; civilizations with 9+ Civics rose **14/59→38/59**, and those with 7+ rose **49/59→58/59**. The change did not produce a comparable fall in other turn-100 measures: mean cities **4.47→4.45**, 4+ cities **43/59→44/59**; mean technologies **9.88→9.86**, 8+ technologies **46/59 in both**; positive net Gold **55/59 in both**; and three population-2+ cities **42/59 in both**. Settler path windows progressed **177/190→177/188**; unit actions completed **11,997/12,010→11,831/11,844**, with zero repeated no-op orders in either profile. Camp response was **46/85→43/84**, a small regression that remains below the gate. The ten-seed result supports keeping the early Civic-foundation route: it materially improves Civic breadth without an observed expansion, technology, or economy regression, though it does not solve the military camp-response gap. This is a turn-100 development benchmark, not proof of a victory or Civ VI-equivalent performance.

### Settler site-distance paired screen (2026-12-07)

Increasing the Settler candidate-site travel-distance penalty from 1.5 to 2.5 was compared against the Civic-foundation version on the same ten Standard seeds. With the candidate, all 60 majors survived versus 59/60 at baseline. Mean cities changed **4.46→4.47**, technologies **9.86→9.85**, Civics **8.95→9.02**; 4+ cities **44/59→45/60**, 8+ technologies **46/59→46/60**, 9+ Civics **38/59→40/60**, positive net Gold **55/59→55/60**, and three population-2+ cities **42/59→50/60**. Settler windows progressed **177/188→154/167** (94.1%→92.2%); unit actions were **11,831/11,844→11,634/11,642** with zero repeated no-op orders. Mean runtime changed **220.9→222.7 seconds/seed** (+0.8%), but seed 56789 rose **262→338 seconds** (+29%), exceeding the established per-seed +25% runtime gate. City-count gain was marginal and inconsistent across seeds, so the distance penalty was reverted to 1.5. The cap-5 experiment below was also reverted.

A separate attempt to raise the global Settler-commitment cap from 4 to 5 was reverted after the same three seeds produced identical turn-100 averages, Settler windows, and unit actions as the cap-4 version. That cap was not the measured expansion bottleneck and should not be revisited without new evidence.

### Science-only Korea–Babylon research-path experiment (2026-12-07)

Ran a Prince/Online, 32x22 Continents match with only Science victory enabled, seed **424242**, Korea versus Babylon, for 220 turns. The run produced no victory by turn 220. Both AIs retained `researchGoal=rocketry` until Rocketry was completed, then shifted to the next spaceship technology; the previous auto-research fallback had been replacing strategic goals with the cheapest available tech after each completion. Candidate changes also make Campus priorities inherit through unique replacements (so Korea's Seowon gets Campus priority), put a legal Campus ahead of routine production for science-goal cities after their current Settler commitment, and prioritize unlocked space projects over routine units/buildings/Wonders.

Science-goal policy is shared by all civilizations when Science is selected. A follow-up Civ VI ability audit corrected the identity weights: Arabia, Australia, Babylon, Brazil, China, Ethiopia, Japan, Korea, Macedon, Maya, the Netherlands, Portugal, Russia, Scotland, Spain, and Vietnam have Science, Eureka, Campus, or other direct Science-production incentives. Leader-only biases cover Kublai Khan, Bull Moose Teddy, Tokugawa, and Wu Zetian; Yongle receives the extra bias only when his expansion Science ability is active. Indonesia and the Ottomans were removed because their Civ VI abilities do not directly support Science. Sejong was not added as a Science-yield bias: Hangul converts the Science rate into Culture when its trigger fires. These are goal-selection hints, not hand-authored AI scripts, and do not claim every ability is implemented. References: [Civilopedia—Vietnam](https://www.civilopedia.net/en-US/rise-and-fall/civilizations/civilization_vietnam/), [2K—Portugal ability](https://newsroom.2k.com/news/civilizationr-vi-new-frontier-pass-portugal-pack-now-available-today), [2K—Kublai Khan ability](https://newsroom-uk.2k.com/news/civilizationr-vi-vietnam-and-kublai-khan-pack-now-available), [Civilopedia—Sejong](https://www.civilopedia.net/en-US/gathering-storm/civilizations/leader_sejong/).

Checked goal selection with all base victory types enabled, Prince 4-major 32x22, seed **13579**, 100 turns. At turn 11, Korea selected Science, Greece Culture, and Zulu Domination; Kongo also selected Science from the live yield/progress score despite having no identity bias. Goals remained stable through turn 101 while Zulu fought a war against Kongo. This confirms one mixed-goal selection sample and shows the shared strategy is not limited to the four Spaceport-test civilizations; it does not verify general selection rates across leaders or seeds.

At turn **121**, Korea had 8 Campuses, 8 Campus buildings, 21 technologies, and 67.5 Science/turn; Babylon had 6 Campuses, 7 Campus buildings, 20 technologies, and 22.4 Science/turn. At turn **171**, Korea had 33 technologies, 138 Science/turn, and only two technologies remaining on the Rocketry route; Babylon had 29 technologies, 43.8 Science/turn, and six route technologies remaining. Korea completed Rocketry by turn **181** and had three Spaceports queued by turn 201. Babylon reached Rocketry by turn 211 and had one Spaceport queued by turn 221. Neither civilization had completed a spaceship milestone by turn 220, so this verifies research-path persistence and Campus/Spaceport construction, not a Science victory. The 220-turn run took 476 seconds (2.17 seconds/turn), which also makes longer Science benchmarks expensive; more seeds and a completed launch sequence remain necessary before judging the goal achieved.

### Science Spaceport commitment iteration (2026-12-07)

The prior run exposed a production allocation flaw: at turn 221 Korea had three Spaceports completed and two Earth Satellite projects in progress, while Babylon had four unfinished Spaceports and no launch project. The AI was opening too many launch sites before any civilization had progressed through its first launch. Science-goal production now counts both completed and queued Spaceports, finishes one before committing a second, and caps the initial parallel launch infrastructure at two.

Replayed the same Korea–Babylon, Prince/Online, Science-only, seed **424242**, 32x22 Continents profile for 260 turns. Babylon completed its Earth Satellite and Moon Landing; Korea completed its Earth Satellite. At turn **261**, Babylon had two completed Spaceports and Korea had one. Neither had completed the Mars project, so neither won. Korea ended at 65 technologies, 10 cities, and 132.3 Science/turn; Babylon at 48 technologies, 10 cities, and 85.3 Science/turn. The run took **793 seconds** (3.05 seconds/turn). This shows the revised launch queue can advance through multiple milestones in this seed, but it is not yet a Science-victory pass; a completed win, reliable Mars completion, and multiple seeds remain unverified.

Cross-checked the same 260-turn profile with Scotland–Arabia, seed **777777**. Scotland completed the Satellite and Moon Landing and started Mars (84 Production progress) by turn **261**, with 70 technologies, 10 cities, and 221.6 Science/turn. Arabia had 45 technologies, 10 cities, and 80.9 Science/turn; it had no completed milestone and its first Spaceport was still at 571/900 Production. Neither civ won. Runtime was **759 seconds** (2.92 seconds/turn). This shows the shared strategy also reaches the Mars stage for Scotland, but the contrast warns that Arabia can lag badly even when selected for a Science goal; keep auditing economy, production, and Spaceport site choices across more leaders and seeds.

### Science Spaceport city selection (2026-12-07)

Changed Spaceport assignment to choose the highest-Production city among cities with an empty queue, district capacity, and a legal site; this prevents city-list order from deciding a costly launch district. The selector also re-evaluates as each city receives an order. On a same-seed 220-turn Scotland–Arabia run, Scotland's best legal site at turn 161 was Edinburgh (34 Production/turn), versus Perth (5); Edinburgh was selected and reached 231/900 at turn 181. By turn 211 its Spaceport was complete and its Earth Satellite project was available; at turn 221 that project had 135 progress. Arabia was still researching Rocketry at turn 221, so its Spaceport-site choice was not exercised. The run took **468 seconds** (2.13 seconds/turn). Scotland's result is consistent with the selector preferring the stronger eligible city, but matches the previous city choice on this map; a seed where several valid cities compete and Arabia has Rocketry remains necessary to measure a causal improvement.

### First Science-victory simulation (2026-12-07)

Extended Scotland–Arabia, Prince/Online, Science-only, seed **777777**, 32x22 Continents with a 300-turn cap and the Spaceport city selector. The game ended early when Scotland won Science at turn **281** (280 simulated turns; **841 seconds**, about 3.00 seconds/turn). Scotland had 10 cities and 70 technologies; it completed Earth Satellite and Moon Landing, then won after progressing the Mars project. Arabia reached 10 cities and 51 technologies, built one Spaceport in Kufa, but had only started Earth Satellite progress (114) by turn 281. The result proves this build can produce a Science win in at least one full base-game simulation, but it is a single successful seed and a large Scotland–Arabia performance gap remains. It does not establish repeatability or equivalent competence across the civilization roster; run more seeds and leader pairings before treating Science AI as robust.

### Science Spaceport district-slot reservation (2026-12-07)

Seed **888888**, Scotland–Arabia, Prince/Online, Science-only, 32x22 Continents exposed a different bottleneck: cities filled their population-limited District capacity with non-launch Districts before Rocketry, and some high-Production cities then had no placeable Spaceport. The AI now reserves the final District slot in its best legal launch city before Rocketry and puts the Spaceport ahead of routine District choices after Rocketry. Replaying the same seed for 220 turns, Arabia had a completed Spaceport in Mecca, a second underway in Basra, and had completed its Earth Satellite by the end (10 cities, 53 technologies); Scotland had 10 cities and 37 technologies but had not completed a launch milestone. At turn 201, Arabia had 90 Satellite progress; by turn 211 it had 558, with its first Spaceport complete. In the earlier run at turn 211, Arabia had no Satellite progress and was still building its first Spaceport in Basra (344/900); it reached 267 Satellite progress by turn 261. A follow-up replay with the queue-inclusive city selector produced the same turn-220 outcome: Arabia had completed the Satellite, while Scotland still had no launch milestone. That replay took **490 seconds** (2.23 seconds/turn). These runs show a substantial same-seed improvement in launch production from reserving a District slot, but neither won; Science performance still varies sharply between the two civilizations.

Cross-roster check: Korea–Babylon, seed **424242**, same Science-only Prince/Online, 32x22 Continents profile, 260 turns. Korea began its Spaceport in Pyongyang by turn 181; Babylon reached Rocketry later and had its first Spaceport in Babylon underway by turn 231. By the end, both had completed the Earth Satellite but neither had completed the Moon Landing or won. Each had 10 cities; Korea had 64 technologies and Babylon 45. Runtime was **774 seconds** (2.98 seconds/turn). This confirms the shared slot reservation and launch behavior works beyond Scotland and Arabia, but not that the AI wins reliably: the earlier run of this seed had Babylon complete the Moon Landing by turn 261, while this run stopped with both civilizations at the Satellite milestone.

### Four-civilization Science-only cross-roster run (2026-12-07)

Prince/Online, Standard rules, 32x22 Continents, no city-states, seed **246810**, Science-only victory, Scotland + Korea + Arabia + Babylon, 300-turn cap. Scotland won Science after **227 simulated turns** (about **1,076 seconds**, 4.74 seconds/turn). Scotland finished with 63 technologies, 31 Civics, 9 cities, and all three launch milestones. Korea reached the Satellite milestone with 55 technologies, 42 Civics, and 10 cities. Arabia had 52 technologies and 9 cities but no completed launch milestone; Babylon had 38 technologies, 28 Civics, and 8 cities without a completed launch milestone. At turn 211, Scotland had completed its first Spaceport and Satellite, Korea was progressing a Satellite project, Arabia had a Spaceport, and Babylon remained three technologies short of Rocketry. This validates a Science victory against three other Science-biased civilizations using the shared strategy, but exposes a large outcome gap and one-seed variance. Repeat on another seed and roster before treating Science victory as reliable.

Second cross-roster confirmation: seed **97531**, same map/rules/speed/turn cap, with Vietnam + Portugal + Australia + Japan. Australia won Science after **239 simulated turns** (**1,567 seconds**, 6.56 seconds/turn), finishing with 63 technologies, 38 Civics, 9 cities, and Satellite/Moon/Mars milestones. Vietnam finished with 52 technologies and 8 cities; Portugal 52 technologies and 6 cities; Japan 39 technologies and 5 cities, with none completing a launch milestone. The winner was Australia rather than Scotland, and the shared science strategy produced wins in two different four-civilization rosters. However, the large gaps (especially Japan's technology and expansion lag) mean this does not establish consistent roster-wide competence; lower-performing civilizations and additional seeds remain required.

Third cross-roster confirmation: seed **86420**, same Prince/Online Science-only profile, with China + Maya + Netherlands + Russia. Maya won after **224 simulated turns** (**948 seconds**, 4.23 seconds/turn), finishing with 63 technologies, 45 Civics, 8 cities, and all three launch milestones. China reached Satellite with 59 technologies and 9 cities; Netherlands had 48 technologies and 8 cities; Russia 47 technologies and 7 cities, neither completing a launch milestone. Together, the three tested rosters all produced a Science victory (Scotland, Australia, Maya), giving **3/3** wins in this controlled four-AI setting. This supports that the path is shared and usable beyond the original example civs. It remains a small, forced-victory sample, not a general AI win rate: trailing-civ performance is still uneven, and mixed-victory games, varied maps/difficulties, plus comparison to Civ VI remain untested.

### Rejected: lethal attack before retreat from Barbarian camps (2026-12-08)

When a military unit was about to withdraw from a nearby camp, it could retreat even when its visible Barbarian target was in range for a predicted lethal attack and the unit was expected to survive retaliation. The AI now takes that attack first, then re-evaluates its next action. The exception is limited to visible Barbarian units within attack range; it does not override city-conquest priorities or take an attack predicted to be non-lethal or fatal to the attacker.

Paired Prince/Standard 6-major, 6-city-state, 100-turn runs on the ten established seeds (12345, 23456, 34567, 45678, 56789, 67890, 78901, 89012, 90123, 10123) recorded **46 successful camp-response windows out of 76 eligible** with the change, versus **43/84** on the saved Civic-foundation reference. The AI executed the lethal-before-retreat branch 18 times. Mean cities moved 4.38→4.43, Technologies 9.87→9.95, and Civics 8.94→8.98; mean net Gold moved 4.83→4.33. Useful unit actions were 11,782/11,842 versus 11,831/11,844, with no repeated no-op orders. Those Standard diagnostics appeared slightly better, although the candidate also had eight fewer eligible camp windows and runtime differences are not attributable to this branch alone.

A dedicated Prince military screen (4 majors, no city-states, 100 turns; seeds 34567, 67890, 10123) contradicted that result: camp response fell from **18/23** on the saved current-code reference to **9/20** with this change. The individual candidate results were 1/4, 4/10, and 4/6 versus 4/4, 10/13, and 4/6. The change was therefore **reverted** despite its Standard-screen result. TypeScript type-check passed before the revert; rerun it on the final tree. Camp-response metrics themselves imply no victory outcome; controlled Domination wins are recorded separately above, but remain a small sample.

### Rejected: Domination target ordering and one initiated front (2026-12-08)

After a four-major Pangaea match on seed **223344** reached turn 250 without a winner, trialed ordering diplomacy targets by nearest uncaptured original capital (then enemy military strength) and limiting a Domination AI to initiating one war at a time. The same-seed candidate produced an **Aztec Domination victory on turn 188** (baseline: no victory by turn 250), capturing the remaining capitals. However, it failed to preserve two important checks: seed **334455** had no winner by turn 250, and seed **112233**, where the archived earlier code had a Zulu victory on turn 140, also had no winner by turn 250 with the candidate. In the latter, Aztec held three original capitals but did not capture Macedon's; war continued past 220 turns. The seed-112233 comparison is an archived regression check, not a paired current-code control. These mixed results do not establish a repeatable gain, and the regression against the known winning seed outweighs one new-seed success. **Rejected and reverted** both diplomacy-order sorting and the one-front limit. This identifies capital capture and multi-front attrition as continuing Domination bottlenecks; it does not invalidate the other recorded Domination victories.

To isolate the two parts, re-ran seed **112233** with only diplomacy-order sorting and the original two-war initiation limit. No victory occurred by turn 250; by the end, Aztec had lost most of its cities and Mongolia and Macedon held captured original capitals. The archived earlier-code Zulu win on this seed was not reproduced. **Rejected and reverted** target sorting as well; neither isolated component has a demonstrated repeatable improvement. This test also was not a paired current-code baseline.

### Domination: one self-initiated war at a time (2026-12-08)

Tested the remaining component alone: Domination AIs may initiate one war at a time, while still defending themselves if other civilizations declare additional wars. In the same four-major Prince/Online, 32x22 Pangaea, Domination-only profile, the Aztec/Mongolia/Zulu/Macedon roster won all three tested seeds: **Zulu on turn 150** (112233), **Aztec on turn 130** (223344), and **Mongolia on turn 137** (334455). Seed 223344's previous-code control reached turn 250 without a winner. Seed 112233's archived earlier-code result was a Zulu win on turn 140, so this candidate was 10 turns slower there; that archived result is not a current-code paired run. This isolated rule is retained as a promising, narrow improvement: **3/3** controlled four-major matches resolved by Domination, but the sample is small, all opponents shared the same victory goal, and the standard 10-seed military/diplomacy gates remain open. TypeScript type-check passes.

### Domination one-front rule: Standard development regression check (2026-12-08)

Compared the isolated one-front rule with the saved Civic-foundation reference on the same ten Prince/Standard seeds (6 majors, 6 city-states, 100 turns). Mean cities changed **4.38→4.47**, technologies **9.87→9.95**, Civics **8.94→8.97**, population-2+ cities **3.43→3.48**, and majors with at least three population-2+ cities **42/60→46/60**. Mean net Gold changed **4.83→4.63**, positive-net-Gold majors **55/60→53/60**, while camp response changed **43/84→44/82**. The measured economy reduction is small and both profiles remain above the 80% positive-Gold gate; the candidate does not show a material Standard-development regression. Combined with the isolated Domination-only 3/3 wins, retain the one-front rule provisionally. This is a paired regression screen, not a proof of Civ VI-level AI or broad war/diplomacy competence; the Standard camp-response gate remains below target.

### Science-only cross-roster confirmation 4 (2026-12-08)

Prince/Online, Standard rules, 32x22 Continents, no city-states, seed **246813**, Science-only victory, Japan + Germany + Mali + Brazil, 300-turn cap. Japan won on turn **237** after **891.5 seconds** (3.76 seconds/turn), with 63 technologies, 30 Civics, 7 cities, and Satellite/Moon/Mars completed. Germany reached Satellite and Moon with 59 technologies, 44 Civics, and 7 cities. Brazil ended with 43 technologies, 30 Civics, and 9 cities; Mali with 35 technologies, 26 Civics, and 6 cities; neither built a Spaceport by the end. This is a fourth Science-only victory across four distinct rosters, supporting that the victory behavior is shared beyond a few hand-picked science leaders. The large technology/Spaceport gap remains an AI balance failure: a Science-goal assignment alone does not ensure each civilization develops a viable launch program. This fourth winner still does not establish a general win rate; standard mixed-victory and cross-difficulty performance remain open.

### Science-focused leaders in a mixed-victory game (2026-12-08)

Prince/Online, Standard rules, 32x22 Pangaea, no city-states, seed **786431**, Domination + Science + Culture + Religion victories enabled, Korea + Babylon + Scotland + Russia, 250-turn cap. All four AIs selected and retained the Science goal, showing that the shared goal-selection strategy works in this mixed-victory roster. **No winner by turn 250**: Korea had 63 technologies, 45 Civics, and 9 cities, and had completed Satellite and Moon; it finished building a second Spaceport at the turn cap, too late to start Mars. Babylon had 57 technologies, 41 Civics, 8 cities, and Satellite; Scotland had 53 technologies, 31 Civics, 10 cities, and no Spaceport; Russia had 58 technologies, 31 Civics, 8 cities, and a Spaceport still in production. Runtime was **1,408.7 seconds** (5.66 seconds/turn). This is a useful near-win, not a victory: forced Science-only wins must not be used as a proxy for success with other victory types enabled. A delayed launch program and strong inter-civilization spread remain open issues. The current initial Science-goal identity bias is a selected list of civilizations/leaders; it has not yet been audited exhaustively across all 50 civilization identities.

The same matchup was extended to a 300-turn cap with no code changes. Babylon won Science on turn **280** after **1,719.4 seconds** (6.16 seconds/turn). Korea finished at 69 technologies, 48 Civics, and 9 cities with Satellite and Moon, but no Mars; Babylon won with 61 technologies, 46 Civics, and 8 cities after completing all three projects. Scotland (59 technologies, 32 Civics, 10 cities) and Russia (63 technologies, 32 Civics, 8 cities) still had no completed Space Race milestone. This proves the turn-250 result was a cutoff immediately before Spaceport completion, rather than a permanently stalled launch order. The larger issue is that only one AI in this mixed-victory roster completed a Science victory despite all four selecting that goal.

### Rejected: add more Spaceport priority to the selected city (2026-12-08)

Raised the selected science city's Spaceport district score above its Campus score, then repeated the exact seed **786431**, roster, map, rules, and 300-turn mixed-victory profile. Every one of the **28** ten-turn state reports matched the baseline exactly. Babylon still won Science on turn **280**; runtime was 1,714.3 seconds versus 1,719.4 seconds, within ordinary run-time noise. The AI was already selecting and building the same Spaceports; this score change did not alter its decisions. **Reverted.** The remaining lag is not explained by this district-score conflict and needs diagnosis from the trailing civs' actual unlocks, district capacity, and city production queues.

### Prioritize a science-goal Spaceport city over its current production (2026-12-08)

The turn-280 trace showed Scotland had available Spaceport sites but every candidate city was locked into another production order. The best site was Perth (29 Production, 2/3 District capacity), queued to build a Mechanized Infantry; Russia's target city Moscow was also locked into routine production. Tested banking the selected city's active order and moving the Spaceport district to the front. Against the same seed-786431 mixed-victory baseline, Scotland queued a Spaceport at Aberdeen by turn 211 (223/900 Production) and Russia queued one at Moscow (603/900), while neither had any Spaceport commitment in the baseline. At turn 231 Russia had completed its Spaceport, and Scotland was at 451/900; the baseline still had neither completed, with Russia's St. Petersburg only at 325/900. Russia completed Satellite by turn 261 while the baseline had no Science milestone; Scotland had a completed Spaceport by turn 271. Babylon still won Science, on turn **275** versus **280** baseline. Runtime changed **1,719.4→1,759.4 seconds** (+2.3%), within the 25% runtime gate. Keep this targeted production override provisionally: it advances two trailing AIs into the launch program without slowing the winner's Science victory, but does not yet show a second winner or a Scotland milestone.

### Preempt queued production for available Space Race projects (2026-12-08)

The Spaceport-only run still had a completed Scottish Spaceport with no launch project queued: every city was locked into an existing order, and `aiCityProduction` returned before reaching the science-project branch. Added a science-goal project plan that picks the best available Spaceport city, banks its current order, and starts the available launch project before the ordinary queue early-return. On the exact same seed **786431**, Korea won Science on turn **243**, versus Babylon on turn **280** in the original baseline and turn **275** with only Spaceport preemption. At turn 211 Korea had completed a Spaceport and started the Satellite; by turn 221 it had completed both the Satellite and Moon Landing. At turn 241 Babylon and Russia had also started Space Race projects, while Scotland had a Spaceport under construction. Runtime was **1,613.7 seconds** (6.64 seconds/turn), about **6.1% shorter** than baseline and within the 25% runtime gate. This is a strong paired single-seed result, not yet evidence of repeatable mixed-victory competence; the other three AIs had not completed the Satellite milestone by turn 241. Keep provisionally and repeat on a different seed before broadening the claim.

Repeated the candidate on seed **424242** with the same four-civilization roster, settings, and 300-turn cap. Scotland won Science on turn **225**; at turn 211 it had completed Satellite and Moon Landing and was researching Nanotechnology. Korea had completed Satellite, Babylon and Russia had not yet completed it. Korea and Babylon fought briefly, but Babylon offered and Korea accepted peace at turn 136; the war was over by turn 141, with no repeated war loop. Scotland finished with 6 cities, 62 technologies, and 31 Civics, so this victory does not show strong empire expansion. Runtime was **1,199.8 seconds** (5.33 seconds/turn). The two mixed-victory runs therefore both produced a Science winner (Korea T243 and Scotland T225), but all four AIs selected Science goals in both runs; this confirms repeated science-race completion only, not mixed-goal balance or the overall AI gates.

Repeated with a different roster on seed **314159**: Arabia, Australia, China, and Japan, on the same 32x22 Pangaea Prince/Online mixed-victory profile. Arabia won Science on turn **219** with 10 cities, 60 technologies, and 45 Civics. By turn 211 Arabia had completed Satellite and Moon Landing; Australia had Satellite, while China and Japan were still in earlier launch stages. Runtime was **925.0 seconds** (4.22 seconds/turn). This is a third consecutive Science win across two rosters and shows the same generic project/Spaceport code works for Arabia too. All four civilizations again selected the Science goal, so this is not evidence of cross-victory strategy selection or full 50-civilization balance. `bestScienceProjectPlan` and its preemption are keyed to `aiVictoryGoal === 'science'`, not to civilization identity; identity-specific goal weights remain a separate, incomplete roster audit.

### Domination peace decisions: losing stalemates versus viable conquest (2026-12-08)

On seed **456789** (Korea, Zulu, Mongolia, Poland; mixed victories; 32x22 Pangaea; Prince/Online), the baseline left Zulu and Mongolia at war through turn 121 after repeated zero-cost peace offers were rejected by both Domination AIs. Zulu had no capital capture by the cap. A first candidate removed the Domination refusal entirely: Zulu accepted peace earlier, but then moved between wars with Mongolia and Poland without capturing a capital by turn 139. Refined the rule to preserve refusal when the recipient's field strength is not below 65% of the offerer's and the deal offers no net compensation; a strongly losing Domination AI may accept peace. Long no-concession AI-AI wars also set a pairwise AI-only cooldown through 20 turns after peace, on top of the normal ten-turn treaty.

In the paired 140-turn candidate, Zulu accepted Poland's 60-Gold offer at turn 72, then rejected free peace from Mongolia while its field force remained competitive and both armies were approaching opposing capitals. At turn 124, after the war had lasted 55 turns and Zulu was clearly outmatched, it accepted Mongolia's no-cost peace offer. The pair did not return to war before turn 139 because of the added cooldown. Zulu was then at war with Poland; Mongolia and Poland were also at war. No capital was captured and the candidate produced no victory by turn 139, so the result supports a narrower diplomatic improvement, not stronger conquest. Keep provisionally; the domination attack/movement gate remains open.

### Domination attacks on nearer discovered cities (2026-12-08)

In the same seed **456789** mixed-goal profile, the capital-only targeting candidate ended with Korea winning Religion on turn **174**; Zulu had 9 cities, and no original capital changed hands. Added per-unit target selection for a discovered city at least three tiles closer than that opponent's original capital, while retaining the capital as the strategic target when it is close. The new run ended with Korea winning Religion on turn **203**. Zulu finished with 11 cities and Mongolia with 7, with no captured capitals. Action traces show Zulu and Mongolia repeatedly selecting nearby cities en route rather than sending every unit directly to a distant capital. This delayed the competing Religion win and kept the domination campaign active longer, but the final city count alone cannot distinguish founded from foreign-origin cities; the sim output now reports `foreignOriginCities` to make that distinction in future runs. The change is promising but not proven to yield a domination victory. Continue the same profile across another seed and inspect foreign-origin city counts before treating it as passed.

### Four-major Domination-only target-ring diagnostic (2026-12-08)

Ran Korea, Zulu, Mongolia, and Poland on Prince/Online, base rules, 32x22 Pangaea, seed **654321**, with Domination as the only enabled victory. By turn **249**, there was no winner. Korea held Mongolia's original capital and had 7 foreign-origin cities; Zulu had 1 foreign-origin city but no captured capital; Mongolia had fallen to 2 cities, and Poland still held Warsaw with full 100/100 walls. The run took **1,605.9 seconds** (6.45 seconds/turn). This confirms that a four-major Domination-only game can stall despite city captures and overwhelming local strength; it does not pass the domination gate.

The turn-241 city-ring telemetry showed all six tiles around Warsaw occupied by Polish units: five Great People on land tiles and a Battleship on the sea tile. No enemy military unit occupied the ring, but it remained uncleared and the city had full HP. Added an objective bonus for visible enemy units adjacent to any enemy original capital under active war, so combat units prioritize clearing those siege blockers; the simulator now emits `domination-capital-ring-clear` traces.

The same profile exposed a separate peace-deal failure: at turn **183**, Korea transferred Mongolia's captured original capital back to Mongolia in return for peace, undoing its Domination progress. AI-controlled Domination civilizations now exclude captured original capitals from their offered city concessions, and the recipient refuses any such transfer if it appears in a peace offer.

The ring-clear-only replay finished at turn **249** with no winner and **0** original capitals held by a non-original owner. The action trace shows units redirected toward Warsaw ring blockers at turns 164 and 179. Two ring blockers were cleared by turn 241, but four civilian units still occupied the ring and the city remained at full HP; Zulu accepted peace with Poland at turn **208**. Korea's temporary capture of Mongolia's capital was again returned through the turn-183 deal. Thus, the ring-clear priority alone is not sufficient and remains unproven.


With both the capital-retention rule and the no-free-peace-offer guard, the same seed still ended at turn **249** without a winner. Korea held Mongolia's original capital (**1** captured capital, **5** foreign-origin cities); Poland held Zulu's original capital, so neither controlled all three rivals' capitals. Korea did not offer the free peace with Poland at turn 223; it offered peace at turn 245 only after its field force had fallen below the losing threshold, and Poland rejected. The capital-retention rule therefore prevents the specific peace-deal reversal, but this match still fails the victory gate.

Turn-241 telemetry again showed Warsaw at 200 HP with full walls and civilian units on three ring tiles. Turn-249 logs show Korea's artillery repeatedly target a forward city at **12,9**, while Warsaw is at **21,3**. The earlier rule that always switches to a discovered city at least three tiles closer can therefore keep an army on forward objectives even when a capital approach exists. Restricted forward-city selection: it now applies only if the capital has no reachable approach and its siege ring is not occupied by hostile units. The capital-ring blocker priority remains active. TypeScript and diff checks pass; run this same seed again before assessing the targeting change.

The capital-focus replay ended at turn **249** with no winner. Korea held Mongolia's capital (**1** captured original capital, **6** foreign-origin cities) and remained at war with all three opponents; Zulu's capital still had full 200 HP at the turn-241 sample. The log now shows sustained direct assaults on the selected original capital, but the city never became besieged. This exposed a range gate in the existing siege-ring planner: it only ran when the target capital was more than 14 tiles from the attacker's home capital. Removed that distance restriction so near and far campaigns can fill a reachable siege ring. This is a new candidate and needs the same-seed replay.

The near-ring replay on seed **654321** also reached turn **249** without a winner. Korea held two captured original capitals (Mongolia and Zulu), while Zulu held Poland's capital; Mongolia retained 8 cities but ended with only **3 military units**, 25 technologies, and 20 Civics, against Korea's 31/34, Zulu's 28/21, and Poland's 30/34. Mongolia's research trace went through Engineering, Animal Husbandry, Iron Working, Machinery, Masonry, Military Engineering, Apprenticeship, Gunpowder, and Metal Casting without researching Horseback Riding or Stirrups; it fielded no Keshig and built no Ordu. This is direct evidence that generic domination tech/unit selection skipped the Mongolian unique package.

The full 250-turn replay of the generic unique-package candidate on the same seed also had **no winner** (249 turns simulated; 1,491.6 seconds). Korea held Mongolia's original capital; Mongolia had 6 cities, no military units remaining, and no Keshig despite having built one Ordu. Korea had 13 cities and 46 technologies, Zulu 10/37, Poland 10/31, and Mongolia 6/33. The Keshig blocker at the end was obsolescence by Field Cannon, showing the planner reached the relevant era too late and failed to field the unit during its useful window. Trade telemetry showed Mongolia had established **6 foreign Trading Posts** and one Trader, but ended with **0/1 active routes**; Korea had 0/4 routes, Zulu 1/1, and Poland 1/1. These results reject the claim that merely adding generic UU/Encampment preferences is enough to exploit every civilization's abilities or win reliably. The route-choice telemetry also found idle Traders with legal route options, leading to a generic fallback that searches all reachable own-city origins before idling.

A first, Mongolia-specific 120-turn trial did research Horseback Riding and Stirrups, but still had no Keshig or Ordu and no foreign Trade Routes. The final-state blocker reported **0 Horses** and required either two improved Horse copies or one plus a completed Encampment; Mongolia also had not researched Bronze Working, the Encampment prerequisite. Korea held Mongolia's capital and Mongolia had four military units at the cap. This demonstrates that reaching the unique unit's technology alone does not produce or employ it: strategic-resource access, the prerequisite District, and trade-route use also matter.

Replaced that one-civilization branch with shared data-driven planning for all civilizations: the AI reads each civilization's declared unique military unit and unique Encampment building, biases production toward the unique unit, prioritizes the prerequisite District/building, and pursues their prerequisite technology chain during Domination. Final simulation output now reports each civilization's leader, unique unit/building, blocker, unit count, and trade-route use. The first same-seed, 120-turn run of this generalized candidate is recorded below.

The generalized candidate reached turn **119** with no winner. Mongolia randomly selected Kublai Khan, retained 9 cities and 5 military units, and built its Ordu; Korea fielded 3 Hwachas and Zulu fielded 8 Impi. Mongolia still had no Keshig because it could not meet the Horse/Encampment production requirement in the capital. Zulu held Poland's capital. Added capacity-aware Trader production for all civilizations once a minimum field force and legal destination exist, enabling route income and each civilization's implemented trade-route abilities.

The generic unique planner now considers all declared shared, additional, and leader-profile military uniques, boosts unique Districts and Improvements from civ metadata, and requests a Builder when a researched unique military unit needs a Strategic Resource that is available on an unworked owned tile. A same-seed 100-turn check after these changes again had no winner (166.1 seconds). Zulu produced **9 Impi** and Korea **1 Hwacha**, while Poland had not researched the technology for Winged Hussars. Mongolia produced no Keshig and ended with **zero owned Horse tiles and zero Horse access**, despite one Trader and three foreign Trading Posts; no opponent had surplus Horses in the trade trace. This confirms the shared planner affects multiple civilizations, and also identifies Mongolia's remaining blocker as a map/trade-access case rather than a civ-specific branch. The 100-turn sample does not establish that the generic unique planner is balanced or effective across the roster.

A closer 80-turn replay showed the unique District/building scheduler still starved military infrastructure while it repeatedly rebuilt field forces. Changed the scheduler to secure one field unit, then commit each available Unique District before refilling to the full minimum force. The latest same-seed run had **2 Seowons for Korea, 1 Ikanda for Zulu, and 1 Ordu for Mongolia** by turn 80. The immediately preceding version had 5 Seowons, 1 Ikanda, and no Ordu, so the added generic unique-content tech routing enabled Mongolia's Ordu but also changed Korea's District timing; this trade-off needs tuning. No winner was reached. Mongolia still had no access to Horses: the map contained three Horse tiles, two owned by Korea and one unowned, while Mongolia had no Horse tile. Unique District/building use is confirmed across three civs, while Keshig resource access and the full Domination gates remain open.

Extended the same replay to check unique-unit resources through diplomacy. AI now requests revealed resources for declared near-term unique military units before those units are unlocked, and an essential Strategic Resource need can trigger a trade even when attitude is poor, while war still blocks trade. On the seed-654321 roster, Korea transferred Horses to Mongolia at turns **56 and 77**; turn 77 was immediately before war began. Mongolia had researched Keshig by turn 80 and had its Ordu, but the war then canceled access to the traded Horses, leaving no Keshig. The AI now uses the trade table for a civilization-specific resource requirement, but its war timing and strategic-resource access still prevent the UU from reaching the field. This is a useful partial result, not a Domination win; keep testing war preparation, deal duration, and resource sourcing.

Fixed the remaining failure in that sequence: a civilization could break its opponent's unique-unit resource deal even though only the opponent needed it. Domination war readiness now holds either side at peace with the partner while an undeployed declared UU depends on their active Strategic Resource deal. The AI also moves an unlocked, trainable UU to the top of the best eligible city's production queue while retaining the interrupted order and its progress. In the same seed-654321 game, Korea supplied Horses to Mongolia at turns **56, 71, and 86**; Mongolia queued a Keshig by turn 81 and the action trace records it striking Korea's capital at turn **97**. By turn 120 it had been lost or upgraded after Field Cannon made Keshig obsolete. Zulu captured Warsaw and finished with 10 cities, 18 Impi, and 3 foreign-origin cities; there was still **no Domination winner** by turn 120 (323.9 seconds). This is the first replay in this line where Mongolia's unique resource chain reaches actual combat. Repeat on other seeds and continue improving campaign completion before treating the change as reliable.

The same-seed Trader follow-up also reached turn **119** without a winner. All four AIs had one active Trade Route and at least one Trader. Mongolia established **3 foreign Trading Posts** and built its Ordu, so the generic Trader production did activate both Örtöö's visibility benefit and Kublai's first-post opportunities before the late-game wars removed foreign routes. It still had no Keshig because the Horse requirement was unmet. Korea fielded 3 Hwachas and Zulu 8 Impi. This confirms several shared unique behaviors work across different civilizations; domination itself remains unresolved. Added route-option and foreign-post checkpoint telemetry for the next longer replay.

### Metadata-driven unique military planning across victory goals (2026-12-08)

Removed the Domination-only restriction from the shared UU research and production planner. All AI victory goals now consider a near-era civilization/leader unique military unit, prioritize its required Technology or Civic, seek its Strategic Resource, and queue one when available. The war declaration gate remains Domination-specific. This covers UU metadata across civilizations rather than selecting Mongolia by name.

Two 100-turn Prince/Online Science-only replays used Korea, Zulu, Mongolia, and Poland. Seed **987654**: Korea fielded 1 Hwacha and built 7 Seowons; Zulu fielded 2 Impi and built an Ikanda; Mongolia fielded 1 Keshig and built an Ordu. Poland had not unlocked its Winged Hussar by turn 100. Seed **123321**: Korea had 0 Hwacha, Zulu 1 Impi plus an Ikanda, and Mongolia 1 Keshig plus an Ordu; Poland's civic target was Mercantilism from turn 71 onward but it had not completed it by turn 100, so it had no Winged Hussar. All four survived both runs, but neither run reached a victory. These samples show the common planner serves multiple UU types and victory paths; they do not establish reliable use across seeds or all civilization abilities. Continue with cross-seed coverage, other unique content classes, and campaign/victory outcomes.

### Shared Unique Building planner across victory paths (2026-12-08)

Replaced the special-case Encampment-only Unique Building production block with a planner based on each leader's declared Unique Building and its District. The same flow now commits the prerequisite District, then builds the Unique Building once; City Center replacements are treated as already having their District. TypeScript and whitespace checks pass.

Science-only roster `Egypt, Japan, Russia, Korea, Poland, Mali`, seed **789123**, Prince/Online, 36x24 Pangaea, 4 City-States, reached turn 100 with all six alive and no victory (611.3 seconds). Telemetry: Egypt fielded 2 Maryannu and built 5 Sphinxes; Poland built 1 Sukiennice; Korea queued a Hwacha in Seoul by the final checkpoint and had 2 Seowons; Russia built 6 Lavras; Mali built 5 Sugubas. Japan had no Electronics Factory; its Samurai was blocked by no owned Iron and the UU's resource requirement. This confirms several unique content classes across six identities, while one seed and one victory profile do not establish all-civilization reliability. Continue auditing UU resource prerequisites and remaining civilization/leader abilities.

### 50-civilization unique inventory and resource-gated UU chain (2026-12-08)

Added `scripts/ai-unique-audit.ts` to print declared UU, Unique Building, Unique District, and Unique Improvement IDs and their Technology/Civic unlocks for every `CIVS` identity. It reports **50 civilizations and no missing data references**. This is an inventory/data-integrity check, not proof that every ability is used in play. The generic planners now read these declarations for research, production, construction, builder priorities, and settlement resource preferences. Settler resource preferences only use resources revealed by the AI's researched Technologies.

On seed **321987**, the 100-turn Prince/Online Science-only replay with Japan, Poland, Mali, and Mongolia showed Japan research the Technology that reveals Iron, work its local Iron, and field **1 Samurai** by turn 100. Poland built **1 Sukiennice** but had not unlocked Winged Hussar; Mali obtained one Iron through trade and had an Encampment queued, but no Mandekalu Cavalry by the checkpoint; Mongolia built its Ordu but had no Horse access and no Keshig. All four survived; no victory was reached. This confirms the generic Civic-locked/resource-reveal chain can work for Japan and surfaces remaining resource and timing blockers for other UUs. It does not meet the full multi-seed or victory gates.

### UU chains after the resource-preparation fixes (2026-12-08)

Extended the seed-321987 Science-only resource roster to turn 150. Japan, Poland, and Mali each fielded a resource-gated UU by turn 150: 1 Samurai, 1 Winged Hussar, and 1 Mandekalu Cavalry. Mongolia still had no Keshig because it had no Horse access; the visible Horse was controlled by another civilization and offers repeatedly failed for lack of stock or because it was reserved for the seller's own demand. All four survived, but there was no victory. The same common resource chain now works across Civic-unlocked and Technology-unlocked UUs, while scarce-resource access remains a real blocker.

The two-way metadata audit then found six unique assets present in unit/improvement data but absent from their civilization declarations: America's P-51, Australia's Outback Station, Gran Colombia's Llanero and Hacienda, Māori's Pā, and Sweden's Open-Air Museum. Added those declarations so the shared planners can see them. The audit now reports 50 civilizations, no missing references, no undeclared `uniqueTo` assets, and no asset-owner mismatches. In a 100-turn Science-only replay (seed **654987**, Prince/Online, 5 majors, 3 City-States, 36x24 Pangaea), Māori built a Marae and **4 Pā** improvements. The other four nations had not yet unlocked their listed assets by turn 100: Digger, Llanero, P-51, Outback Station, Hacienda, Film Studio, or Open-Air Museum remained absent/locked according to the final tech/civic state. All five survived; no victory was reached. Continue at longer horizons and across seeds to verify those later-era assets and overall victory behavior.

### Generic UU resource preparation and threatened-city defense (2026-12-08)

Extended the shared trade-route chooser to score route yields against each civilization's selected victory goal and reward newly established foreign Trading Posts; Örtöö and Gerege receive additional value when those abilities are present. The resource-gated UU planner can now claim a revealed, unowned strategic-resource plot before the unit's unlock is complete, and Builder priorities then work it. During war, a damaged city or visible nearby enemy can interrupt a non-military production order for a defender; an endangered city can also spend available Gold on an affordable military unit.

Paired Prince/Online Domination-only runs on seed **456789** used Korea, Zulu, Mongolia, and Poland. In the earlier run Mongolia was eliminated by turn **51**; by turn 100 Korea held two captured capitals, while no civilization had won. With emergency defense and Gold purchases enabled, Mongolia remained alive through turn **60**, but its only city had **1 HP** and its army had only two units; Korea eliminated it by turn **71**. Mongolia still had no Keshig and no Horse access in that variant. Another variant acquired a neutral Horse tile, but the resource remained unimproved before the city came under renewed attack. Defensive production and emergency purchases delayed elimination on this seed but did not prevent it. These changes are not a passed defense or Domination gate. Mongolia's survival, expansion, and UU timing remain weak and require additional seeds and tactical review.

The seed map contained Horses, but none were within two tiles of Mongolia's previous start; the weak resource-bias score had placed Karakorum at **11,18** while the nearest Horse was at **7,15**. Raised the weight of every declared `startBiasResources` preference to match the terrain-bias score, rather than adding a Mongolia-specific map rule. On the paired seed, Mongolia instead started at **26,5** beside an owned Horse at **27,4**. It expanded to **5 cities by turn 61**, fielded a Keshig by turn **81**, and completed an Ordu; by turn **100** it had **6 cities, 1 Keshig, 1 Ordu, 5 foreign Trading Posts**, and remained alive at war with Zulu. Mongolia's field strength was **466** versus Zulu's **160** at turn 81. No Domination victory occurred; Mongolia had not captured an original capital by turn 100. This is a strong paired start/resource and unique-use improvement on one seed, not yet a repeatability or victory pass.

### Generic local-district preparation for resource-gated Unique Units (2026-12-08)

The seed **987654** run had exposed a queue deadlock: Kublai Khan's Mongolia owned one improved Horse and had a Keshig queued, but never built the Encampment required in that same city to train the unit. Added a metadata-driven planner for any declared resource-gated Unique Unit. In the Base Game ruleset it detects the one-copy-plus-local-district blocker, prioritizes a suitable district in the city already queuing the unit, and moves the district ahead of the blocked order; it does not run under Gathering Storm's stockpile rules. This is shared behavior, not a `civ.civ === 'mongolia'` branch.

On the paired seed **987654**, the prior run ended with **8 Mongolian cities**, one captured Polish capital, and **0 Keshigs**; the queue remained blocked on the local Encampment requirement. The candidate ended with **6 cities**, **0 captured capitals**, **1 completed Ordu**, and **1 Keshig** fielded. Thus it demonstrably resolves the unique-unit production blocker and improves fielding the civ's declared UU, while the empire/capture outcome regressed on this single paired seed. All four majors survived; no Domination victory occurred. The change passes compilation, but needs broader seeds and other resource-gated civs before drawing a roster-wide conclusion.

The final-priority version was also run on seed **456789** with Korea, Zulu, Mongolia, and Poland. Mongolia (Genghis Khan) finished with **5 cities, 4 Keshigs, and 1 Ordu**, with one improved Horse; this is direct evidence the generic rule supports both Genghis and Kublai configurations, but it still captured **0** original capitals. Korea fielded Hwachas and had four Seowons; Zulu fielded Impis and had an Ikanda; Poland completed its Sukiennice but did not unlock its Winged Hussar. No victory was reached. The run finished all four majors' turns, but Korea had captured Warsaw, so combat strength translated into a city capture for Korea rather than Mongolia. Mongolia's Keshig production is now reliable on these two tested maps; its operational use, target selection, and capital-capture rate remain open problems. This is a small four-civ sample, not a 50-civilization pass.

### Domination assault safety and capital-capture replay (2026-12-08)

Added a generic city-combat safeguard: an AI melee unit will not take a predicted lethal city retaliation when the strike cannot capture the city. In the preceding seed-456789 action trace, a 53-HP Warrior and a Spearman died striking a full-health city; the candidate trace instead shows a Horseman survive a city strike and move into Zulu's original capital on turn **62**. By turn **100**, the Zulu capital belonged to Mongolia, Zulu was eliminated, Mongolia had **3 Keshigs and an Ordu**, and Mongolia was still at war with Korea and Poland. Korea had captured Poland's original capital. No Domination victory had occurred by turn 100. This is meaningful conquest progress on one fixed seed, not a victory pass.

A preceding experiment required three units to reach a four-tile staging radius before declaring a Domination war, and later required a city-capturing unit in that radius. On the same seed, units repeatedly logged `gather-for-domination-no-path`; all majors remained at peace through turn 100. That location gate was removed. The current war gate requires at least three land units and one city-capturing unit, while keeping the unique-unit/resource preparation and city-combat survival checks. The current 100-turn run is documented above; a longer continuation and other seeds are still needed to evaluate victory reliability.

The corrected 150-turn continuation of seed **456789** (Prince/Online, 32x22 Pangaea, Korea, Zulu, Mongolia, Poland, Domination-only) did not produce a victory. It simulated 149 turns before the turn limit. Mongolia (Genghis Khan) finished with **11 cities**, **1 Keshig**, **1 Ordu**, **3 Mongolian foreign Trading Posts**, and **1/1 active Trade Route**; it captured Zulu's original capital and later held cities from Poland. Zulu and Poland were eliminated, while Korea held Poland's original capital. Korea had **12 cities**, **8 Hwachas**, and one captured capital. Mongolia accepted a peace offer from Korea that transferred a city; the game ended with both survivors at peace and no Domination victory. This confirms that the AI can produce its declared UU, establish the unique Trading Post/visibility benefit, and capture a rival capital in this sample. It also exposes major gaps: only one Keshig remained by turn 150, the Mongol army did not take Korea's capital, and diplomacy ended the war with a city concession rather than a completed conquest. One seed cannot establish consistent strength or roster-wide unique exploitation.

Added a shared AI military-upgrade decision: in friendly territory, when a unit has movement and enough Gold/resources, upgrade it if the available target's combat-value estimate improves by at least six points; the upgrade then consumes its movement as the game action does. A controlled in-game probe changed Mongolia's Keshig to a Field Cannon after granting Ballistics and 2,000 Gold, spent **520 Gold**, and ended the unit's movement. The natural seed-456789 100-turn run emitted **zero** upgrade actions, so the behavior is mechanically verified for a UU but has not yet demonstrated self-play impact. It needs profiles where upgrades become available and paired outcome comparison before acceptance.

Added simulation diagnostics for each civilization's completed Technology IDs, Era, and current unit-upgrade blockers. The 120-turn seed-456789 Domination replay showed the missing Machinery/Ballistics technologies were the actual blockers. A generic Domination upgrade-goal candidate then reached **24 technologies**, held **9 cities**, fielded **2 Keshigs and 2 Crossbowmen**, and had Ballistics as its research target at turn 120; it had not completed Ballistics or upgraded a unit, and no victory occurred. More aggressive variants that forced the Domination/upgrade route through peacetime, or raised the Unique Unit bonus, ended at **19–21 technologies**, **9 cities**, and only **1 Keshig**, still with no upgrade or victory. **Rejected:** do not continuously force the upgrade route between wars or over-weight it; retain the lighter data-driven upgrade-goal candidate, and continue toward the Ballistics completion and unit-action gates with more seeds.

### Wartime unique-unit force target (2026-12-08)

The unique-unit planner previously stopped preparing a civ's military package as soon as it found one fielded or queued unique military unit. Changed the shared rule to target **two** eligible unique military units for any Domination civ currently at war, counting both fielded units and production queues; peacetime and other victory goals retain a one-unit target. Candidate selection still comes from each civilization and leader's declared unique-unit metadata, with normal era, obsolescence, resource, district, and production blockers applied. There is no Mongolia-specific branch.

On the paired seed **456789** 120-turn Domination run (Prince/Online, 32x22 Pangaea, Korea/Zulu/Mongolia/Poland), Mongolia fielded **2 Keshigs**, had **9 cities**, **24 technologies**, captured Zulu's original capital, and remained at war with Korea at turn 120. Korea had **845** field strength versus Mongolia's **325** and was besieging Mongolia's original capital; Mongolia had not captured Korea's capital, and no Domination victory occurred. This shows the force target can produce two declared UUs in a live campaign, but the stronger opponent still had the advantage. One seed and one UU roster do not verify this for other civilizations, nor establish that two is the right target in every war; expand paired-seed and cross-civ coverage before treating it as accepted AI strength.

A separate 100-turn run on seed **222222** used Rome (Julius Caesar), Japan, Aztec, and Scotland, all set to Domination. All four survived and expanded to **5, 6, 6, and 7 cities** respectively. The Aztecs fielded an Eagle Warrior; Rome had no Legion, Japan no Samurai, and Scotland no Highlander by turn 100. Rome fought Japan and Scotland, with no capital captured and no victory. Diagnostics show Rome had no owned Iron and the Legion needed two improved copies or one copy plus a local Encampment; Japan's Samurai was legal in Kyoto with one Iron copy but none were fielded; Scotland had not unlocked Rifling for its Highlander; and the Eagle Warrior had become obsolete after Swordsmen became available. Removing the era-only filter from the shared UU planner did not change the turn-100 outcomes on a paired replay, so that fix alone was insufficient. The trace showed Japan acquiring Iron from Aztec diplomacy at turn **94**; under base rules it then needed a completed Encampment in the training city. A 120-turn replay reached that point: Japan had **8 cities**, **0 Samurai fielded**, and **2 Samurai orders queued** (Kyoto and Osaka) while still at war with Rome. This verifies that the generic system can use a trade to unlock another civ's UU and queue the UU after satisfying its local district requirement, but the preparation came late and the unit had not reached the field by turn 120. The trace also contained repeated resource-shortage evaluations ending `no-stock`; they were not accepted offers, but are unnecessary repeated work and may obscure useful trade telemetry.

### Shared strength estimates and executable AI peace offers (2026-12-08)

Removed Keshig/Jong-name checks from AI movement-escort selection; the shared unit catalog now declares escort passenger categories/capacity, while ordinary military units retain the generic civilian/Support escort behavior. Unit combat tags keep selected combat exceptions in data. A shared opponent-aware field-strength estimate is used by both AI war planning and peace evaluation; it accounts for the wounded-unit penalty and distinguishes melee from ranged bonuses.

On seed **654321** (Prince/Online, 32x22 Pangaea, Korea/Zulu/Mongolia/Poland, Domination-only, turnLimit 120), the paired 110-turn run before correcting peace Gold terms took **481.1 seconds**, ended with Mongolia–Poland still at war for **34 turns**, no capital captures, and no peace offer pending. Telemetry exposed `invalid-terms`: fractional treasury balances were being placed in Gold fields that require whole numbers. After flooring offer amounts to affordable whole Gold, the same seed/settings reached peace offers that were accepted at turns **95** (Mongolia–Poland, Mongolia pays 60), **105** (Mongolia–Zulu, pays 59), and **106** (Mongolia–Korea, pays 9). By turn 111 only Korea–Poland remained at war; all four original capitals were still held by their owners, and no Domination victory occurred. Runtime was **587.5 seconds** (+22.1% versus the paired 110-turn run, below the 25% runtime regression gate for this one sample); the game had 84 units versus 71 before the peace offers worked, so this comparison includes substantial changed AI behavior and is not a pure microbenchmark. Compile and whitespace checks passed. This fixes a concrete diplomacy-rule blocker, but neither the 30-turn stale-war rule nor campaign/victory quality is yet validated across multiple seeds. The shared unique-unit planner reads each civilization/leader's catalog; explicit civilization affinity lists and some ability implementations remain, so this is not a complete metadata migration or a roster-wide AI pass.

The current shared-strength/peace candidate was also run on seed **456789** for 120 turns with the same roster, map, difficulty, speed, and victory setting. It ended with **23 cities** and **57 units**; Mongolia held Zulu's original capital, Korea held Poland's, and Zulu was eliminated, but Korea's capital remained with Korea and no Domination victory occurred. Mongolia fielded **2 Keshigs** and its Ordu; the trace contains Keshig attacks, so this seed demonstrates actual UU deployment and combat rather than only production. Multiple AI–AI peace deals were accepted with valid integer Gold; no `invalid-terms` blocker appeared. This is a second useful seed, but it also exposes weak campaign completion: by turn 120 only Korea–Poland and Mongolia–Poland were still at war for 4 and 2 turns, respectively, and Mongolia's force estimate was below Korea's. Two seeds do not establish reliable domination or cross-civilization unique exploitation.

### Generic victory scoring from civilization content (2026-12-08)

Removed the hardcoded science/culture/religion/domination civilization and leader whitelists, and the separate martial/commercial diplomacy lists. Victory selection now uses current empire yields, progress, force, wars, and captured capitals; shared catalog metadata adds signals from each civilization's declared unique districts, improvements, buildings, military units compared with their replacements, and structured civilization `Mods`. The AI rechecks every 30 turns and switches only when the new goal leads by at least 1.5 score points. Simulator diagnostics include the goal-change turn and the score gap against the closest alternative.

An early uncapped pass picked Domination for all four civs in one 60-turn default-victory seed, so its military and unique-unit contribution was reduced and bounded. The current candidate was run for **60 turns** with all default victories on seeds **456789** and **654321** (4 randomized civilizations, Prince, 32×22 map). Final goals were respectively **4 Science** and **2 Science / 2 Culture**. On seed 654321, Scythia switched from Science to Culture at turn 31 and held that goal through turn 60; Aztec selected Culture at the start. Seed 456789 stayed Science because no alternative led by the 1.5-point switch threshold. Neither run produced a winner. This verifies that the generic scorer can respond to evolving game state without the old civilization whitelist, while the scoring scale and victory outcomes remain unvalidated. Separate 110-turn Domination-only replays on both seeds also ended without a victory; they showed Keshigs used in combat on seed 456789, while on seed 654321 Mongolia reached Ballistics after Keshig had become obsolete. These runs demonstrate catalog-driven scoring and unique-use only narrowly; they do not pass the victory or roster-wide unique-use gates. TypeScript and whitespace checks passed after the current changes.

### Current mixed-victory 110-turn follow-up after research foundation (2026-12-08)

Replayed the current code on seeds **456789** and **654321** for 110 turns with four randomized major civilizations, Prince/Online, and the default victories enabled. The Writing-first foundation and near-term unique-tech routing raised the seed-456789 technology counts compared with its earlier 110-turn candidate: Ottomans **14** (previously 6), Vietnam **13** (5), Inca **11** (5), Brazil **9** (9). Seed 654321 finished at Scythia **13**, Aztec **12**, Phoenicia **14**, and India **13** technologies. Civic counts ranged from **8 to 13**.

There was **no winner** and **no foreign capital capture** in either match. The final city counts were 2–5 on seed 456789 and 3–6 on seed 654321. The catalog-driven unit planner fielded Scythian Saka Horse Archers (2), Aztec Eagle Warriors (3), Phoenician Biremes (2), and Indian Varu (2) on seed 654321; the four seed-456789 civilizations had not unlocked their declared unique units by the cap. This confirms that the shared planner can produce distinct available uniques across multiple civilizations, but does not verify tactical exploitation for every ability or a reliable victory. Both matches remain development diagnostics, not passing completion evidence.

### Current Standard 10-seed profile after research and unique planning changes (2026-12-08)

Ran the current code with Prince, Standard speed, 6 majors + 6 city-states, 100 turns on seeds **12345, 23456, 34567, 45678, 56789, 67890, 78901, 89012, 90123, and 10123**. No seed produced a victory. Across the ten seeds, mean cities per major were **4.15**, mean technologies **10.37**, mean Civics **9.55**, mean net Gold **6.12**, and mean cities at population 2+ **3.17**. Positive net Gold was observed for **55/60 majors (91.7%)**. **43/60 (71.7%)** had at least three population-2+ cities.

The unit-action observer recorded **11,307/11,312 useful-action windows (99.96%)**, with no repeated no-op order. Conditional Settler route progress was **153/157 windows (97.5%)**; this does not measure the share of all Settlers that acquired a valid target. Standard-profile camp response was **46/63 windows (73.0%)**, a diagnostic only; the dedicated military profile is still required for the camp gate. The observed positive-Gold share passes its threshold, while city mean and population coverage fail their gates. This profile does not establish the per-major technology/Civic medians or diplomacy gate from the rounded aggregate values, and it is not evidence of victory or Civ VI-equivalent performance.

### Current military-stress profile baseline (2026-12-08)

Ran the current code for 100 turns on the same ten seeds, with 4 majors, no City-States, Prince, and a 32×22 map. The stress harness declared war between a met pair when the prospective attacker had at least **1.25×** the opponent's field strength and neither side was already fighting another major. One seed had no eligible pair; the other nine triggered a war.

Camp response was **49/70 (70.0%)**, below the 75% gate; among the 28 camp windows with a path-cost comparison, only **9** made measurable route progress. Unit action was **7,077/7,087 (99.86%)**, with zero repeated no-op orders. Of the nine triggered wars, seven made objective progress within 10 turns, eight were reassessed with a peace deal by the checkpoint, and none captured a city. Every war either made progress or triggered peace reassessment; two campaigns had no damage, occupation, or capture before peace. No match produced a winner. This profile confirms reliable action coverage and legal war de-escalation, but camp response and conversion of force advantage into captures remain open.

### Rejected: move Settler production ahead of Unique packages (2026-12-08)

On paired Standard seeds **12345, 23456, and 34567**, moved an eligible Settler check ahead of optional Unique Unit and Unique District production, while keeping a minimum military unit first and requiring the existing field-force floor during active wars. Mean cities changed **4.17→4.28** and majors with at least three population-2+ cities changed **13/18→16/18**. The gains came with lower mean technologies (**10.39→10.22**), Civics (**9.67→9.44**), positive-Gold majors (**17/18→16/18**), camp-response (**17/25→19/33**, 68.0%→57.6%), and conditional Settler path progress (**49/51→55/63**, 96.1%→87.3%). Unit-action coverage changed **3,215/3,218→2,931/2,935**; the candidate also delayed unique-unit production in some civs. **Rejected and reverted:** the city-count gain was small, while the camp and Settler-path rates declined and unique timing worsened. This three-seed screen is not a full-profile conclusion.

### Rejected: lower damaged-camp support threshold (2026-12-08)

On the same ten military-stress seeds, a temporary change counted any nearby ally at **30 HP** as camp support instead of requiring **40 HP**. Camp windows changed **49/70 (70.0%)→52/75 (69.3%)**; path-comparable windows that made progress changed **9/28 (32.1%)→12/33 (36.4%)**. Of nine triggered wars, objective progress changed **7→8**, while peace reassessments remained **8** and captures remained **0**. The candidate had minor economy/expansion movement (mean cities **3.80→3.70**, technologies **10.45→10.38**, Civics **9.28→9.20**, positive Gold **36/40→36/40**, and 3 population-2+ cities **28/40→29/40**). Mean runtime rose **42.7→56.0 seconds per seed (+31.1%)**, above the 25% stability gate, although the paired median increase was 15.0% and two late-seed measurements were roughly double their baseline; runtime causality therefore needs a repeat before any performance claim. **Rejected and reverted:** the route/war signals are too small to justify the profile-level mean regression, and the camp-response gate did not improve. A different approach to grouping and routing camp defenders is needed; this profile still has no city captures or victories.

### Rejected: aggregate nearby camp support by estimated force (2026-12-08)

A shared combat-estimate candidate summed nearby allies' effective field strength (including wounds and shared civilization/unit bonuses) instead of asking whether any one ally had at least 40 HP. The calculation was later limited to units in the 45–54 HP retreat band and the nearest nearby camp was selected with a one-pass scan. Across the same ten military-stress seeds, camp response changed **49/70 (70.0%)→51/70 (72.9%)**, route progress **9/28 (32.1%)→12/29 (41.4%)**, and positive-Gold majors **36/40→37/40**; mean cities, Technologies, Civics, and population-2+ cities changed only slightly. Of eight triggered wars, seven made objective progress and eight received peace reassessment; captures and winners remained **0**. Mean runtime changed **42.7→57.4 seconds per seed (+34.4%)**, while paired median runtime rose **12.0%**; four seeds ran 50–84% slower and the other six were within 15%. **Rejected and reverted:** the military gains are small and the measured profile mean exceeds the 25% stability gate. The large first-four-seed runtime increase should be rechecked in an interleaved timing run before attributing it to this logic. Camp response remains below target and the war fixture still produces no captures.

### Safe Barbarian counterattack before camp withdrawal (2026-12-08)

The military trace showed wounded units retreating before evaluating a favorable attack against a nearby Barbarian camp defender. Added a shared, rules-aware exception: in the moderate retreat band, a unit may attack a visible Barbarian within three tiles of the nearby camp first if the combat estimate predicts a kill or leaves the unit above its normal retreat threshold. Critically wounded units still withdraw. A fast range prefilter avoids invoking the full attack scorer when no camp defender can be attacked.

On the full ten-seed military-stress profile, camp response rose **49/70 (70.0%)→61/75 (81.3%)**, crossing the 75% target; route-comparable progress rose **9/28 (32.1%)→15/32 (46.9%)**. The new decision was used **17** times. Useful-action coverage remained **6,989/7,003 (99.80%)**, with zero repeated no-op orders. Mean cities changed **3.80→3.88**, technologies **10.45→10.58**, Civics **9.28→9.40**, net Gold **5.51→6.04**, population-2+ cities **3.10→3.18**, positive-Gold majors **36/40→37/40**, and majors with three population-2+ cities remained **28/40**. Seven of eight triggered wars made objective progress, eight were reassessed with peace, and there were still **0** captures or winners. This improves the camp gate but does not solve sustained conquest.

Runtime remains uncertain: the first full candidate run averaged **55.3 seconds/seed** (paired mean **+33.9%**, median **+10.9%**); a second full run with the range prefilter produced identical decision/economy summaries and averaged **58.8 seconds/seed** (paired mean **+35.4%**, median **+20.1%**). Several paired seeds varied sharply while the remaining seeds were near baseline. Retain this quality improvement provisionally because it crosses the camp-response gate, but repeat interleaved baseline/candidate timings before treating runtime as a confirmed regression or clearing the stability gate.

The safe-counterattack implementation was tightened to score only visible, attackable Barbarian units near the camp and resolve the selected attack directly, rather than running the all-target scorer and attack loop. On the exact final code, the same ten-seed profile retained the **61/75** camp response, **15/32** route progress, **17** safe counterattacks, **6,989/7,003** useful actions, and zero repeated no-ops. Runtime averaged **42.9 seconds/seed** versus the baseline's **42.7**; paired mean delta was **+3.8%** and paired median **−2.1%**, clearing the 25% runtime gate on this run. Three interleaved seed pairs (12345, 89012, 10123) had baseline/candidate runtimes **24.5/40.2**, **33.3/38.5**, and **52.6/51.9 seconds**; this confirms a seed-specific cost on 12345 but no broad slowdown. The full-profile runtime and camp improvements are confirmed for this candidate, while city capture, victory reliability, and other profile gates remain open. TypeScript and whitespace checks passed.

### First Settler ahead of the first strategic yield district (2026-12-08)

The Standard trace showed first Settlers arriving around turns 31–45, while the shared production planner could queue a strategic yield district before any Settler. Added a conditional priority for exactly the first Settler commitment when the empire still has a legal reachable founding site; it continues to honor the existing minimum-field-force check and does not displace later Settlers. On paired Prince Standard seeds **12345, 23456, 34567** (6 majors + 6 City-States, turn 100), mean cities changed **4.11→4.17**: Vietnam founded one additional city on seed 12345 (its last founding moved from turn 92 to turns 81 and 96). Seeds 23456 and 34567 had unchanged city totals. Mean technologies were unchanged (**10.45**), Civics **9.67→9.61**, net Gold **6.18→6.38**, cities at population 2+ **2.78** in both, positive-Gold majors **17/18** in both, and majors with three population-2+ cities **13/18** in both. Settler progress remained **50/52**, useful actions changed **3,160/3,163→3,162/3,165**, and no repeated no-op orders occurred. This is a small, low-regression expansion gain, not a pass for the five-city mean gate; keep provisional and validate on the full Standard profile.

A follow-up also deferred the first Trader until after the first eligible Settler. On the same three seeds it produced no city-count gain over baseline (mean **4.11**), while mean Gold fell to **5.11** from **6.18**, mean Technologies to **10.17** from **10.45**, and majors with three population-2+ cities from **13/18** to **12/18**. **Rejected and reverted:** keep the current first-Trader timing and retain only the first-Settler-before-district rule.

### Revalidated current Standard 10-seed baseline (2026-12-08)

Re-ran the exact current worktree at Prince, Standard speed, 6 majors + 6 City-States, 100 turns, on seeds **12345, 23456, 34567, 45678, 56789, 67890, 78901, 89012, 90123, and 10123**. All 60 majors survived and every game reached turn 100. Mean cities were **4.18** (median 4); **44/60 (73.3%)** majors had at least four cities. Technology median was **10.5**, with **50/60 (83.3%)** reaching eight; Civic median was **9**, with **59/60 (98.3%)** reaching seven. Positive net Gold was **56/60 (93.3%)**; **44/60 (73.3%)** had at least three population-2+ cities. Conditional Settler path progress was **161/168 (95.8%)**. Useful unit actions were **11,288/11,306 (99.84%)**, with zero repeated no-op orders. Standard-profile camp response was **47/57 (82.5%)**, which is a diagnostic and does not replace the military-profile gate. Mean runtime was **230.1 seconds per seed**.

The selected victory goal was Science for **57/60** majors and Culture for **3/60**. No match had a winner by turn 100. This profile passes the Research, positive-Gold, and useful-action indicators, but fails the five-city mean target, four-city share, and three population-2+ city share. The strategy distribution also confirms a strong Science skew. Treat this as the paired baseline for changes to victory-goal selection; report changes to economy, expansion, research, and runtime alongside any increase in goal diversity. It does not establish full-game victory reliability or parity with Civ VI.

### Rejected: large Culture and military-goal score rebalance (2026-12-08)

A first paired screen on Standard seeds **12345, 23456, and 34567** sharply reduced Science's base/technology weight while doubling Culture's yield weight and raising Religion/Domination baselines. Goal counts changed from **17 Science / 1 Culture** to **4 Science / 14 Culture** across 18 majors; no Religion or Domination goals appeared. Mean cities changed **4.17→4.00**, technologies **10.44→10.61**, Civics **9.61→9.72**, net Gold **6.38→5.60**, and population-2+ cities **2.78→2.94**. Majors with three population-2+ cities remained **13/18**, positive-Gold majors remained **17/18**. Mean runtime rose **233.7→286.7 seconds per seed (+22.7%)**, with the third paired seed at **366.6 seconds** versus **276.1** baseline (+32.8%). **Rejected:** this replaces a Science skew with a Culture skew, produces no Religion/Domination plans, lowers expansion/gold, and has a large seed-specific runtime regression. The score adjustment was narrowed; a generic comparator for standalone Unique Units was added so their military value can inform Domination without civilization-name branches.

### Rejected: mild victory-score rebalance with standalone Unique Unit signals (2026-12-09)

The moderated follow-up restored most original Science/Culture yield weights, added only a small Culture/Religion baseline adjustment, and raised Domination's use of catalog-derived Unique Unit strength. It also compares standalone Unique Units with a same-class/domain/era ordinary unit so they receive a generic military signal. On the same three paired Standard seeds, goal counts were **17 Science / 1 Culture** both before and after; the candidate therefore did not resolve the demonstrated goal skew. Mean city, Technology, Civic, Gold, and population-2+ results were unchanged at displayed precision (**4.17**, **10.44**, **9.61**, **6.38**, **2.78**); runtime was **235.3 seconds per seed** versus **233.7** baseline (+0.7%). **Inconclusive for unique-unit bias but rejected as a goal-balance fix:** keep the generic standalone-unit comparator, expose final score breakdowns in the benchmark, and use those measurements to tune a more discriminating but not flatly culture-heavy strategy model.

The added score diagnostics on seed **23456** explain the remaining skew: every major still chose Science, with final Science/Culture/Domination scores of Rome **11.45/9.54/5.12**, Spain **12.20/7.46/2.75**, Sumeria **9.80/6.70/4.00**, Mapuche **8.30/6.79/3.38**, Sweden **7.80/7.54/2.63**, and Kongo **8.55/5.98/2.97**. Culture was close only for Sweden; Science's absolute score usually led by 2.5–5.8 points. This points to uncalibrated cross-category score scales and weak Domination opportunity signals, rather than a lack of goal-change frequency. Further work should compare competitive potential on a common scale and test whether a UU's advantage is sufficient to justify a military plan before the AI already has a force lead.

### Promising: stronger generic military Unique Unit signal (2026-12-09)

Raised the catalog-derived combat-value difference for a Unique Unit from **1/8** to **1/4** of its inferred replacement-equivalent and increased its contribution to Domination scoring. This works for both declared replacements and standalone units by comparing the latter to the closest ordinary unit of the same class, domain, and era. No civilization ID is checked. On the paired Standard seeds **12345, 23456, 34567**, final goals changed from **17 Science / 1 Culture** to **13 Science / 3 Domination / 2 Culture**. Sumeria selected Domination and fielded a War-Cart; Byzantium selected Domination and entered two wars. No foreign cities were captured and no match had a winner. Mean cities changed **4.17→4.06**, Technologies **10.44→10.22**, Civics **9.61→9.56**, net Gold **6.38→6.44**, and cities at population 2+ **2.78→3.00**. All **18/18** majors had positive net Gold; **13/18** had at least three population-2+ cities. Useful unit actions were **3,254/3,256**, with zero repeated no-ops. Mean runtime changed **233.7→249.3 seconds per seed (+6.7%)**, below the 25% gate. This is a promising three-seed screen, not acceptance evidence: the city/Technology means declined slightly, the two new Domination plans did not capture cities, and the full ten-seed Standard and military profiles remain required.

### Full paired Standard screen: stronger generic military Unique Unit signal (2026-12-09)

Completed the same Prince/Standard, 6-major + 6-City-State, 100-turn profile on all ten baseline seeds. Candidate data combines the first six completed seeds, isolated seed **78901**, and the final three seeds; each reached turn 100. Across the 60 majors, goal distribution changed from **57 Science / 3 Culture / 0 Domination** to **38 Science / 6 Culture / 16 Domination**. Domination intent rose and AI–AI wars increased from **0 to 9**, but no candidate game had a winner and no AI held a foreign city. Paired means moved **cities 4.18→4.02**, **Technologies 10.33→9.93**, **Civics 9.58→9.23**, **net Gold 6.33→6.90**, **population-2+ cities 3.12→3.23**. Majors with at least four cities fell **44/60→39/60**; positive-Gold majors rose **56/60→57/60**; majors with at least three population-2+ cities rose **44/60→47/60**. Useful unit actions were **11,288/11,306→11,672/11,714**, with zero repeated no-ops in both. Camp response was **47/57→51/63** (82.5%→81.0%). Mean runtime rose **230.1→247.8 seconds per seed (+7.7%)**, below the 25% gate.

This is not an acceptance result: stronger UU scoring creates meaningful military intent and more wars, but not a single capture, while city count and research regress. Final war snapshots show declarations only **2–6 turns** before turn 100 in three games, suggesting the AI commits too late to make progress. A follow-up diagnostic records when goals change and wars begin, so the next iteration can target campaign timing rather than further inflating the UU score. The ten-seed screen had no victories under either configuration; conquest-capable victory behavior remains unproven.

### Timing-aware, role-aware unique military scoring (2026-12-09)

Changed the shared Unique Unit bias to account for research/civic distance, era gap, domain, and whether the unit can capture a city. A distant Medieval UU no longer counts at full value for an Ancient empire, and naval/ranged support units contribute less to a land-capital conquest plan than units that can occupy a city. No civilization identity is checked. On paired seeds **34567, 67890, and 10123**, final goals moved from **16 Science / 2 Culture** in baseline and **8 Science / 7 Domination / 3 Culture** with the unattenuated UU bias to **14 Science / 1 Culture / 3 Domination** with timing/role weighting. The candidate mean cities were **4.11** versus baseline **4.17** and unattenuated **3.89**; Technologies **9.61** versus **10.06** and **9.33**; Civics **9.11** versus **9.83** and **9.06**; net Gold **7.57** versus **7.40** and **7.78**; population-2+ cities **3.11** versus **3.22** and **3.22**. Useful actions remained high and no repeated no-op orders occurred. No game had a winner or captured a foreign city. The timing model reduces premature Domination selection and improves city/Technology means against the earlier bias, but still trails baseline research; a full ten-seed rerun and dedicated conquest profile remain necessary.

The full paired Standard ten-seed rerun is now complete. Timing/role weighting produced **52 Science / 6 Domination / 2 Culture** goals, compared with baseline **57 Science / 3 Culture** and unattenuated UU scoring **38 Science / 16 Domination / 6 Culture**. Mean cities were **4.17** (baseline **4.18**, unattenuated **4.02**); Technologies **10.08** (**10.33**, **9.93**); Civics **9.28** (**9.58**, **9.23**); net Gold **6.49** (**6.33**, **6.90**); population-2+ cities **3.15** (**3.12**, **3.23**). At least four cities: **43/60**, versus **44/60** and **39/60**. Positive net Gold: **56/60** in all configurations; at least three population-2+ cities: **46/60**, versus **44/60** and **47/60**. Useful unit actions were **11,343/11,361** with zero repeated no-ops; baseline was **11,288/11,306**, also with zero. Camp responses were **46/58** versus **47/57**. No setup produced a winner or captured a foreign city; timing-aware AI declared two wars, versus zero at baseline and nine with unattenuated UU bias. The timing-aware scorer restores nearly all of the expansion/economy losses from unattenuated UU scoring while adding a small number of Domination plans, but does not prove any victory path. A domination-only 120-turn profile is the next test for campaign execution.

### Domination-only roster screen: unique units and conquest (2026-12-09)

Ran three Prince/Online, default-size **58x35 Pangaea** matches to turn **120** with only Domination victory enabled and a fixed roster of Mongolia, Rome, Sumeria, Byzantium, Poland, and Korea. All **18/18** majors began with a Domination plan. No game had a winner. Foreign cities held at the end were **2, 2, and 0** across the seeds; one opponent was eliminated in the second seed. Mongolia held one city in the first seed but fielded **zero Keshigs in all three**. Sumeria fielded **6, 1, and 4 War-Carts**, confirming its early unique can enter the field, but it did not produce a victory. Rome fielded a Legion in only one of the three seeds. Wars began in all three matches, though several ended before turn 120.

This screen shows that a shared Domination plan can occasionally take cities and exploit a near-term Unique Unit such as the War-Cart, but Mongolia's Keshig is not reached or fielded in the same profile, and the AI does not turn these conquests into victory. It does not identify whether Mongolia lacked Stirrups, Horses, a valid local Encampment, or production commitment; the benchmark now reports each declared Unique Unit's unlock, strategic resource access, trainability, fielded count, and queued count to isolate that next. No civ-specific strategy branch is justified from this screen alone. The three-seed screen is diagnostic, not proof of domination competence.

The seed-12345 diagnostic isolated Mongolia's Keshig blockers at turn 120: Mongolia had completed **12 technologies**, but not **Stirrups**, had **0 accessible Horses**, and had neither fielded nor queued a Keshig; the unit was not yet available. This is an unlock-and-resource acquisition problem before it is a production or campaign-use problem. In the same position, Rome's Legion was unlocked and available but not queued or fielded, while Sumeria's War-Cart was unlocked, available, and fielded **6** times. Byzantium's Tagma and Poland's Winged Hussar were still gated by their respective Civics and Iron access. The data supports improving shared strategic tech/resource planning for near-term declared UUs, while separately investigating why an available Legion was not committed. It does not justify a Mongolia-only branch.

### Provisional: rank declared Unique Units with military upgrades (2026-12-09)

The Domination research chooser previously returned the highest-scoring army upgrade immediately whenever one existed, before comparing it with a civ's declared UU tech. Changed it to rank both candidate types together, gave declared UUs a bounded readiness bonus, and expanded the distance at which Domination AIs seek the strategic resource for a near-era UU through diplomacy. The logic reads unit metadata and the current civ's declared units; it does not check a civilization ID.

On paired seed **12345**, Mongolia's research target changed from Machinery to **Stirrups**, which is the Keshig's unlock, but it still had no Horse access and fielded **0 Keshigs** by turn 120. The map had two Horse deposits, neither owned by Mongolia at game start. Total cities remained **31** and no city was captured beyond baseline; AI wars increased **2→4**. Mongolia's completed Technologies changed **12→11**, Rome's **10→7**, Sumeria's War-Carts **6→2**, and Sumeria held **1→0** foreign cities; Poland added one city. No victory occurred in either run. This single paired seed shows the new scorer can select the UU unlock but does not yet show better campaign outcomes, and the wider score changes have mixed results. A second paired diagnostic with Horses adjacent to Mongolia's start is running before deciding whether to keep or revise this candidate.

The second paired seed **10123** did **not** have Horse directly adjacent to Mongolia's starting position; that earlier description came from a diagnostic probe that accidentally used a smaller map. The benchmark's default map was 58x35, with Mongolia starting at **(25,11)**. At turn 120, candidate Mongolia had **4 cities, 10 Technologies, and 0 Horse access** while researching Apprenticeship toward Stirrups; it fielded **0 Keshigs**. Baseline Mongolia had **3 cities and 10 Technologies**, also with no foreign city held. Across all six majors, total cities changed **31→32**, no city was captured, and no winner emerged. Rome's Legion was fielded in both setups (one unit); Sumeria fielded **4 War-Carts** at baseline and **3** in the candidate. The candidate adds one city on this seed but still fails to reach or use Mongolia's UU. Keep the scorer provisional; it does not meet the campaign criterion.

Further seed-10123 diagnostics found two Horse tiles inside Mongolia's borders at turn 120, at **(19,19)** and **(17,20)**. These were acquired after founding cities at turn 97 and 112, not near the original capital; the nearest Builder was at **(22,15)**. Both Horse tiles were known, had a valid Pasture action, and had open Builder paths of **4** and **5** steps; neither was improved. The Builder had **3 charges**, movement, and was not sleeping. Charge-aware Builder accounting produced identical outcomes, so exhausted charge counts were not the blocker. Builder traces recorded only generic improvement actions and no move to a Unique Unit resource. A matching synthetic state confirms `missingUniqueUnitResources` includes Horses when Mongolia has Animal Husbandry, no UU in the field/queue, and no Horse access.

### Generic UU resource plan and extended seed-10123 replay (2026-12-09)

The trace exposed a queue starvation issue: even after the AI selected Stirrups, production queues could keep a Builder from being produced in time to improve a newly acquired UU resource. Added a shared production priority that puts a Builder ahead of a long queue when a declared UU needs a missing strategic resource, an owned workable deposit exists, and no usable Builder is already committed. This uses each civ's declared UU metadata and applies to any matching civilization; it has no Mongolia-specific branch.

The 150-turn continuation of seed **10123** confirms the plan now reaches the map task: Mongolia's Builder recognized the Horse requirement at turn **117**, moved toward tile **(19,19)**, and built its Pasture by turn **122**. By turn 150, Mongolia owned and improved **two** Horse deposits and had resource access, but had only **11 Technologies** and was still researching Stirrups (**269/390**); it fielded and queued **0 Keshigs**. The game ended at turn 150 with **38 total cities**, **9 wars started**, no foreign city held by Mongolia, and **no winner**. The resource/building chain is now demonstrated for this one civilization and seed, while research speed, unit production, and campaign success remain unresolved. This is not evidence of roster-wide UU use or Domination competence.

### Rejected: expanded UU combat value in victory selection (2026-12-09)

A trial added attack strength, target-class and cavalry-role bonuses, range, wounded-target damage, unused-movement strength, support, and defensive penalties to each UU's strategic combat value. It used unit metadata and did not check civ or leader IDs. The same six-civilization roster and seeds (**34567, 67890, 10123**) were run for 100 turns with all normal victories enabled, once with and once without this change.

The trial shifted final plans from **17 Science / 1 Domination** to **13 Science / 5 Domination** and fielded more War-Carts (**5→9**), but no game won. It held two foreign cities in one game while Mongolia was eliminated in that same seed. Mean cities fell **4.28→4.11**, Technologies **10.72→10.39**, Civics **9.50→9.00**, and net Gold **8.00→7.33**; population-2+ cities rose **3.17→3.28**. Useful unit actions changed **3,314/3,314→3,477/3,479**, with no repeated no-ops; camp responses changed **23/29→24/31**. The conquest gain did not offset the expansion, research, and economy losses or the elimination. **Rejected:** reverted the victory-selection scoring change. Keep the existing metadata-driven UU planner and seek improvements in production/use and campaign execution without inflating general Domination intent.

A second trial applied those combat traits directly to military-unit production ranking instead of victory selection. On the same paired seeds, all gameplay summaries were identical to the reference: **17 Science / 1 Domination**, no wins or conquests, identical city/research/economy measures, and the same fielded UUs. Runtime rose from **193.8 to 286.3 seconds per seed (+47.7%)**. **Rejected and reverted:** the repeated trait calculations changed no decisions and breached the existing 25% runtime budget. The current AI continues to use catalog metadata for UU unlock/resource/production plans, while tactical combat strength remains resolved by the combat system itself.

### Research and Civic progress-stall telemetry (2026-12-09)

Added the opt-in `research-diagnostics` benchmark flag. It compares each AI's active Technology and Civic progress before and after every full turn, and reports any five-turn zero-progress streak while Science or Culture yield is positive. Ran the standard 6-major + 6-city-state Prince profile to turn 100 on seeds **12345, 23456, and 34567**. All **18** majors survived; the Technology median was **10**, with **15/18** at 8 or more; Civic median was **9**, with **18/18** at 7 or more. The maximum no-progress streak was **0 turns** for both Technologies and Civics, with **no qualifying stalls**. On this sample, the research gates pass and the earlier research concern is pacing/priority and seed variance rather than a stuck progress counter. The three-seed result is not a substitute for the ten-seed acceptance profile; the expanded telemetry can now be used on that profile.

### Rejected: food focus for young and Settler-producing cities (2026-12-09)

Added a shared citizen-allocation rule: AI cities at population 1, and cities at population 2 or less while producing a Settler, use Food focus; other AI cities return to Balanced focus. This is based on city state, not civilization identity. It is intended to help new cities grow and reduce the population loss caused by Settler production.

The first paired screen on seeds **12345, 23456, and 34567** suggested Civic and population gains, but the follow-up on **45678, 56789, and 67890** exposed worse expansion and economy on multiple seeds. Across all six seeds, mean cities changed **4.31→3.86**, Technologies **10.61→10.31**, Civics **7.72→9.42**, net Gold **5.21→7.28**, and population-2+ cities **3.20→3.03**. Majors with at least four cities changed **26/36→25/36**, positive-net-Gold majors **34/36→32/36**, and majors with at least three population-2+ cities **24/36→25/36**. **Rejected and reverted:** the Civic and Gold gains do not compensate for the lower city count, Technology progress, population-2+ count, and positive-Gold coverage. The baseline comparison uses the archived same-seed standard-profile runs; treat this six-seed screen as evidence to reject the rule, not as a substitute for the full ten-seed acceptance profile.

### Baseline before unique-resource start access change (2026-12-09)

Re-ran the current shared UU planner on three Prince/Online, 58x35 Pangaea, 6-major + 6-city-state matches through turn 100 with Domination as the only enabled victory. Every major selected Domination. Across the 18 majors, mean cities were **3.72**, technologies **8.94**, and Civics **7.89**; all had positive net Gold. The three games started **1, 3, and 5** wars, but none captured a foreign city or produced a winner. Unit control covered **3,571/3,574** observed actions with zero repeated no-op orders; Settler movement progressed in **40/46** eligible windows, and Barbarian camp responses were **8/14**.

The roster included Mongolia, Rome, Sumeria, Byzantium, Poland, and Korea. Sumeria fielded War-Carts in all three games (**3, 2, and 1**); Rome fielded Legions in two (**1 each**); Byzantium fielded a Dromon in one. Korea built a Seowon in all three. Mongolia fielded **0/3 Keshigs** and had no Horse access in any game, even though the maps contained **4, 2, and 3** Horse tiles; none were known by Mongolia at turn 100. Its research was pursuing the Keshig's Stirrups in two seeds, but the remaining blocker was resource discovery/access. Tagma, Winged Hussar, and Hwacha were also still behind their Civic/Technology unlocks at this horizon.

This confirms that the planner deploys resource-free or currently reachable UU content across several civilizations without a Mongolia-specific branch. It also shows the current generic system does not yet guarantee access to a resource-gated UU, and that wars under this six-major profile did not become city captures by turn 100. The next work should target resource discovery/acquisition and sustained city assaults; this sample does not establish victory competence or roster-wide unique exploitation.

### Provisional: derive starting strategic resources from Unique Unit metadata (2026-12-09)

Raised the generic map-start score for declared resource preferences and, when a valid tile exists, place a nearby copy of the strategic resource required by a civilization's declared Unique Unit if the start area has none. The code reads the civilization's shared/additional/leader UU definitions and the existing resource start-bias list; it does not check a civilization ID. It skips UUs unavailable to the selected leader variant and resource requirements disabled by the selected ruleset. This addresses the observed case where Horses existed on the map but were 7–13 tiles from Mongolia's start and never discovered or acquired by turn 100.

In a three-seed start probe (**12345, 23456, 34567**), Mongolia now had a Horse one tile from its Settler in **3/3** starts; the baseline nearest-Horse distances were **7, 13, and 10**. On the same three six-major + six-city-state Domination-only 100-turn seeds, Mongolia had Horse access and improved **2, 1, and 1** copies, compared with **0/3** access before. Its city counts changed **3→5**, **4→6**, and **3→3**. No Keshig was unlocked by turn 100 in these three candidate games; in one seed the AI was already researching Stirrups, so the resource was resolved before the technology gate.

The broad 100-turn screen is mixed and not an acceptance result. Candidate versus baseline means were cities **3.50→3.72**, Technologies **8.56→8.94**, Civics **7.89→7.89**, net Gold **6.27→6.72**, and population-2+ cities **2.89→3.11** (candidate listed first). AI–AI war starts rose **9→13**. Neither configuration won or held a foreign city by turn 100. Because the start/resource change shifts maps and therefore downstream random events, these three seeds are a screening comparison, not a clean isolated estimate of map-independent AI quality.

An extended candidate run on seed **34567** reached turn **120** with Mongolia at Stirrups **336/390**, one Horse owned and improved, and one foreign city held. At turn **150**, Mongolia had unlocked Keshig, fielded **2**, queued **1**, retained its improved Horse, and held **2** foreign-origin cities. The match still had no winner; Poland had been reduced to one city. Across all six majors at turn 150, means were **4.67 cities**, **11.83 Technologies**, **10.67 Civics**, and **6.70 net Gold**; **5/6** had positive net Gold and **4/6** had at least three population-2+ cities. Unit control was **3,024/3,028** observed actions, with zero repeated no-op orders; Settler progress was **17/19** eligible windows and camp responses **14/21**.

This demonstrates the generic resource-to-unique-unit chain for Mongolia in one extended seed, not that the adjustment improves all civilizations. Keep it provisional while testing resource-gated UU starts across more civs and measuring a paired Standard profile and conquest outcomes. The AI completion gates remain open.

### Provisional: shared Unique Unit resource acquisition and production gates (2026-12-09)

The AI now traces resource-gated Unique Units from each selected civilization/leader's declared unit IDs into the unit catalog's resource, unlock, era, and ruleset requirements. Builder targeting, Gold tile purchases, diplomatic resource needs/reserves, and Settler resource-site scoring use a shared strategic-resource target. In Base/Rise & Fall, the target is two improved copies unless the empire has the appropriate completed training District, in which case one copy can support production. Gathering Storm uses its stockpile target. The relevance horizon is shared by Builder and diplomacy planning, so distant UU resources do not displace near-term work. The all-civilization unique audit now prints each declared UU's resource requirement; it reports **50 civilizations** and **no missing references**.

The expanded benchmark now distinguishes prerequisite-unlocked from actually trainable UUs and prints city-level blockers. That exposed an empire-duplication bug: each city could independently queue a training District for one resource-gated UU. Added an empire-wide completed-or-queued District check before that special commitment. In the candidate's turn-90 snapshot only one Encampment was in the visible queues; by turn 100 Rome showed two Encampments in production. The special-path guard therefore needs a paired multi-seed check and a further audit of overlapping production priorities before duplicate District investment can be considered resolved.

Ran that same Prince, six-major/six-city-state, Domination-only profile through turn 100 on seeds **45678, 56789, and 67890**, with the fixed roster Mongolia/Rome/Sumeria/Byzantium/Poland/Korea. Across 18 majors, means were **3.72 cities**, **8.44 Technologies**, **7.44 Civics**, and **6.90 net Gold**; **18/18** had positive Gold, **12/18** had at least three population-2+ cities, and unit control was **3,348/3,348** observed actions with no repeated no-op orders. Camp response was **6/9** eligible windows. There were **14 wars**, no foreign-city captures, and no winner.

Sumeria fielded **2, 3, and 2 War-Carts**. Mongolia did not field a Keshig in any seed; Horse access was **1, 2, and 1**, with **0, 1, and 1** improved copies respectively, and Stirrups remained in the research path. Rome did not field a Legion in any seed; Iron access was **0, 1, and 1**. In one seed Iron Working was still in research; in the two where Legion was unlocked, the unit was blocked by the missing second improved copy or completed Encampment. Byzantium queued a Dromon in all three games, and the benchmark found at least one eligible coastal training city; none had fielded it by turn 100. Tagma, Winged Hussar, and Hwacha were still locked by their respective Civic/Technology requirements. There were **280** no-stock evaluations total, including **165** for Strategic Resources, and no completed resource deal. In seed 56789, **79/98** strategic no-stock evaluations were Iron and **19/98** were Horses; Rome repeatedly found no Iron stock with several partners, while Mongolia found no Horse stock.

This three-seed screen verifies that declared UU metadata informs research/resource planning and that the benchmark can expose the actual production blocker. It does **not** show reliable deployment of resource-gated UUs or successful diplomacy: only Sumeria consistently fielded its unique unit, and resource-gated UU trades found no supplier stock. The sample remains below the city, Technology, and Civic goals, and no military victory occurred. Continue with paired multi-seed runs that report UU unlock, access, completed training District, fielded count, and trade availability separately; the overall AI acceptance gates remain open.

### Unique resource and District trace follow-up (2026-12-09)

Added a distinct `blocked-by-war` resource-trade observation so diplomatic shortages during war no longer disappear from the benchmark or get conflated with ordinary peace-time evaluations. Re-running seed **56789** with the fixed six-civ Domination roster through turn 100 produced **289 no-stock evaluations**, **8 blocked by war**, **0 reserved-for-own-demand**, and **0 completed resource deals**. Iron accounted for **237 no-stock** observations and Horses **30 no-stock + 8 war-blocked**. This indicates that war explains only a small share of missed trades in this seed; there generally was no seller-side accessible surplus to trade.

The builder trace shows Mongolia began deliberately routing to Horses at turn **71** and improved its second accessible copy by turn **74**. Rome did not reveal/plan for Iron until turn **95**; its Builder was still moving between Iron tiles at turn 100, and Rome had no completed Encampment or trainable Legion. The same run had two queued Roman Encampments at turn 100. Updated the generic UU District planner to reuse a matching queued district plan before considering a new city. On the paired seed replay, the turn-100 snapshot showed one Encampment still queued and one Roma production slot had advanced to a Settler; Rome still had **0 trainable/fielded Legions** and the overall economy, research, unit-control, trade, and victory metrics were unchanged. This removes the observed duplicate pending investment in this seed, but it does not yet accelerate Legion deployment; the district completion and the choice to actually train the UU remain open issues.

Extended the patched replay of seed **56789** to turn **120**. Rome had acquired/improved its second Iron copy, the generic planner reported **5 trainable cities**, and Rome fielded **2 Legions**; Mongolia maintained two Horse accesses but still had Keshig locked behind Stirrups. The match reached **27 cities** and **7 war starts**, with no winner by turn 120. Resource trade telemetry rose to **433 no-stock**, **10 reserved for seller demand**, and **34 blocked by war**, with no completed resource deals. This confirms the generic resource → training eligibility → UU production chain can complete for Rome in this seed after the duplicate district commitment was reduced, but not yet that it works reliably across civilizations or reaches a domination victory.

Ran the same roster to turn **120** on seed **45678** to check cross-seed consistency. Rome did not acquire Iron or field a Legion; Mongolia researched Stirrups and unlocked Keshig but had **0 Horse access**, so it also fielded none. Sumeria fielded **2 War-Carts** and Byzantium **1 Dromon**; no match winner emerged. A turn-1 map inspection confirmed Mongolia's start resource placement had put Horses on its initial city-center tile. By turn 120 that tile belonged to Korea, and Mongolia was at war with Korea; the failure here is loss of its starting resource territory during conquest, rather than failure to place a nearby resource. The six-civ match reached **35 cities** and **4 war starts**; the trade path completed two Luxury deals but no Strategic Resource deal (**241 no-stock, 69 reserved for seller demand, 0 war-blocked**). This second seed shows that resource/start provisioning and technology unlocks are not enough: AI must retain or recapture resource-bearing territory, and UU deployment remains matchup- and seed-dependent.

### Provisional: retake a lost home Capital before pursuing other Capitals (2026-12-09)

The benchmark now records each city's ownership changes. On seed **45678**, it confirmed Korea captured Mongolia's original Capital Karakorum on turn **116**; Mongolia took Byzantium's Capital Constantinople on turn **117**, and Rome took Constantinople from Mongolia on turn **121**. Mongolia had not retaken Karakorum at turn 120. The Domination unit planner now ranks a lost home Capital ahead of foreign original Capitals for both direct strikes and campaign movement, with separate action reasons for recapture.

Replayed the same fixed roster to turn **130**. Mongolia retook Karakorum on turn **125**, restoring access to its Horse tile. By turn 130, it had Keshig unlocked, one accessible Horse, one trainable city, and a Keshig in Karakorum's queue at **49.5/160** production. The baseline at turn 120 had Karakorum still under Korea and no Horse access; its turn-120 summary recorded ordinary attacks on other Capitals and no recapture-specific decisions. In the candidate, the benchmark counted **18** recapture-directed unit actions (6 assaults, 3 siege-ring moves, 9 direct strikes). The match still had no winner; Mongolia held no foreign city at turn 130, having lost Constantinople to Rome. This is evidence that home-Capital recovery can restore a unique-resource path and queue the relevant UU in this seed, but conquest and victory reliability remain unproven.

### Provisional: include defending units when evaluating melee city assaults (2026-12-09)

A dedicated city-assault stress run on seed **45678** exposed a lethal gap in attack evaluation. Georgia's Warrior attacked Maya's 200-HP, unwalled Capital, taking it to **152 HP** while falling to **72 HP**. The next assault reduced the city to **119 HP**, but the Warrior died before it could capture; the remaining attackers were lost and the city healed back to full. The ordinary city-strike guard considered only the city's own retaliation and missed the defending units that could attack the exposed capturer on their next turn.

The shared city-strike path now estimates damage from enemy combat units already able to attack the melee unit from their current positions, with their next-turn movement/attack readiness restored. The same guard now applies to domination Capital strikes, which previously bypassed it. Replaying the identical seed and setup reduced attacker losses from **5 units / 500 HP** to **2 units / 261 HP**. The city was still not captured; after the reduced pressure the attacker made peace before completing the assault. A second eligible assault on seed **34567** lost **1 unit / 202 HP**, also without capture. Seed **23456** had no eligible setup and is excluded. Across the two eligible candidate stress cases, attackers lost **3 units / 463 HP total**, while neither captured its target. Keep this change provisional: it improves force preservation in these two cases but has not improved the conquest gate. Next investigate campaign readiness, siege/capturer composition, and the peace reassessment that ends these attacks. This small synthetic sample does not establish natural-war or victory performance.

Added attacker/defender force snapshots to natural-war telemetry: unit composition, number of City-capturing units, ranged/siege count, field strength, and city count. A two-seed Domination-only comparison on the fixed Mongolia/Rome/Sumeria/Byzantium/Poland/Korea roster showed campaigns sometimes opening with only three field units, including a post-declaration Mongolia–Poland snapshot with **three Slingers and no capturer**. Since snapshots are taken after the full turn, the missing unit may already have died in the first exchange; this is evidence of a fragile opening force, not proof of the exact declaration-time composition.

Raised the shared Domination war-readiness gate from **3 land units + 1 capturer** to **4 land units + 2 capturers + 1 ranged/siege unit**. Replayed seeds **45678** and **56789** to turn 100. War starts changed **2→1** and **6→2**, respectively; there were still **0 city captures and 0 victories** in either configuration. Seed 45678 kept one credible Rome–Byzantium opening (four attacker units, two capturers, two ranged units, **80** estimated strength versus two defender units and **40** strength). Seed 56789 ended with **27 vs 25 cities**, mean technologies **8.33 vs 7.33**, civics **7.50 vs 7.33**, and net Gold **4.42 vs 3.32**; the guarded configuration had **1,091/1,092** observed unit actions versus **1,046/1,046** before. The metrics are mixed and only two seeds; the stricter gate remains provisional until an extended run shows it can convert prepared wars into captures and does not delay Domination indefinitely.

### Provisional: cap duplicate Unique Unit production across the empire (2026-12-09)

The turn-150 Rome snapshot showed **1 Legion fielded and 4 queued** across four cities, while Sumeria had **3 War-Carts fielded and 4 queued**. The strategic UU package planner itself caps one or two commitments, but the generic wartime force builder could bypass that planner and repeatedly choose the same UU because it carried a unit-specific score bonus. Added an empire-wide queue cap based on the same target count as the package planner, and banked queued copies beyond the target while preserving the most advanced production progress. This also repairs already-existing duplicate queues in AI games.

Replayed seed **56789** on the fixed six-civ Domination roster through turn **120**. Before the queue cap, Rome had **1 Legion fielded / 3 queued**, Sumeria **3 War-Carts / 3 queued**, and there were **0 captures**. With the cap, Rome had **2 Legions / 0 queued**, Sumeria **2 War-Carts / 0 queued**, and Rome captured Warsaw on turn **117**. Mean cities were unchanged (**3.67**), Technology rose **9.50→9.50**, Civics **8.83→9.00**, and Gold fell **5.00→4.23**. War starts rose **4→6**; unit action coverage changed **1,527/1,551→1,472/1,494**, with zero repeated no-op orders in both runs. No victory occurred by turn 120. This paired single-seed result is encouraging for production diversity and actual city capture, but the action coverage/economy changes and higher war count need cross-seed follow-up before the change is accepted.

Checked seed **45678** through turn **120** with the same queue cap. No civ had more than its strategic target of queued/fielded declared UUs; the match had **34 cities**, **3 wars**, no captures, and no victory. Mean cities were **4.67**, technologies **12.33**, civics **9.50**, and net Gold **4.72**; observed unit action coverage was **1,650/1,650** with zero repeated no-op orders. Thus the queue cap also prevents duplicate unique queues in a second seed, but its conquest effect varies: Warsaw was captured in seed 56789, while no city changed hands in seed 45678. Continue to a turn-150 follow-up on seed 56789 and expand to other civilization rosters before accepting the production change as an overall AI improvement.

Extended the queue-capped seed **56789** to turn **150**. Rome's Legion production remained capped at **2 fielded / 0 queued**, and it had diversified its queues into Crossbowmen and Heavy Chariots; Sumeria held **2 War-Carts / 0 queued**. Rome captured Poland's original Capital Warsaw on turn **117**, but Poland retook it on turn **150**. The match ended with **29 cities**, **8 wars**, **2 city ownership changes**, and **no winner**. Mean cities were **3.83**, technologies **12.33**, civics **10.83**, and net Gold **8.53**; unit action coverage was **2,456/2,560**, with zero repeated no-op orders. The UU production cap is working in this seed, but the campaign still cannot reliably hold a captured Capital and the ownership record confirms a late-game recapture. The strategic plan needs to protect/relieve captured Capitals while pursuing the remaining ones; AI victory competence remains unproven.

Added a shared wartime garrison order: when a civilization owns an original Capital captured from a still-hostile civilization, one city-capturing unit stays on that city tile and attacks reachable enemies rather than abandoning the Capital for a different front. Replaying the same queue-capped seed **56789** to turn **150** kept Warsaw under Rome's control; the prior run lost it to Poland on turn **150**. The benchmark recorded **5** garrison movements, **11** turns holding the captured Capital, and **7** attacks to defend it. Rome ended with **6 cities** and one foreign Capital, and retained its **2 Legion / 0 queued** composition. The game still had **29 cities**, **8 wars**, and no winner. Mean net Gold fell **8.53→5.25** versus the no-garrison replay; cities remained **3.83** on average, while unit actions were **2,440/2,544** versus **2,456/2,560**, both with zero repeated no-op orders. This one-seed replay suggests the garrison order prevents an observed recapture, but its economic cost and effect on further conquest need a longer run and cross-seed check. Do not treat the AI as release-stable or the victory gate as passed.

Extended the garrison-enabled seed **56789** to turn **180**. Warsaw remained under Rome's control after its turn-117 capture. Mongolia captured Sumeria's original Capital Uruk on turn **156**, then took Kish, Eridu, and Ur by turn 179. Sumeria had lost all units and was down to **2 cities**; Mongolia held **11 cities**, including **4 foreign-origin cities**, and fielded **2 Keshigs**. Rome held Warsaw, while no civilization had yet won; the match had **33 cities** and **10 wars**. Mean cities were **4.50**, technologies **14.50**, civics **11.83**, and net Gold **9.73**; unit action coverage was **3,368/3,580**, with zero repeated no-op orders. This is real conquest progress across multiple captures and two Unique Units, and both capitals held by their new owners remained captured through turn 180. The game still has not ended in a Domination victory; continue the campaign and repeat the longer horizon on additional seeds before any stability or release claim.

Continued the same profile to turn **210**. Mongolia had **14 cities**, **7 foreign-origin cities**, and one fielded Keshig. It had eliminated Sumeria, captured Uruk, and taken Antioch and Chersonesus from Byzantium; its army reached **27 units**. Rome held Warsaw and had **11 cities**. The city-history trace showed new captures by Rome and Mongolia in turns 193–210, including Rome taking two additional Sumerian cities and two Polish cities, and Mongolia taking two more Byzantine cities. The game reached **39 cities** and **12 wars**, with no winner; average cities were **5.67**, Technologies **16.00**, Civics **13.17**, and net Gold **10.53**. Unit action coverage was **4,825/5,167**, with zero repeated no-op orders. Mongolia remained at war with Byzantium and had not yet opened a front against Rome by turn 210, so its route to the remaining original Capitals is still unfinished. This verifies sustained conquest for this one Domination-only seed, not a completed victory or a roster-wide AI result.

Extended the same simulation to turn **240**. Mongolia reached **16 cities** and held **9 foreign-origin cities**, eliminating Sumeria and capturing Byzantium's original Capital Constantinople; Rome reached **11 cities** and held **5 foreign-origin cities**. Byzantium survived with 2 cities; Poland had 3 and Korea 2. There was still **no winner**. The game recorded **39 cities**, **12 wars started**, and **10 wars ended**; means were **5.67 cities**, **17.33 Technologies**, **14 Civics**, and **6.60 net Gold**. Useful unit actions were **5,894/6,364**, with zero repeated no-op orders. Mongolia remained in three wars (Byzantium and two city-states), while Rome had one active war (Poland). The longer horizon confirms sustained conquest and capital capture, but also exposes a prolonged unfinished Byzantine front and no Domination victory. This is still one seed and does not justify a release or stability claim.

The final snapshot exposed an offensive-war accounting defect: Domination's one-front cap was described as limiting wars the AI initiates, but the running count included every major war, including defensive wars. The counter also started at zero and was filled during civ-ID iteration, so a war with a later-ID civilization could be omitted temporarily. Changed it to count all currently active, major-civ wars initiated by this AI before the diplomacy loop, excluding suzerainty wars; accepting peace decrements the count only for one of those wars. This should allow an AI defending itself to prepare its intended offensive without accidentally treating a defensive war as its own campaign. The change is provisional pending a paired simulation; it does not address the unfinished siege of Byzantium or prove a victory path.

### Rejected: exclude defensive wars from the Domination front cap (2026-12-09)

Replayed the same seed, roster, map, settings, and 240-turn Domination-only profile with the experimental initiator-only cap. The previous configuration ended with **39 cities**: Mongolia had **16 cities / 9 foreign-origin cities**, Rome 11, Sumeria was eliminated, and there was no winner. The candidate ended with **40 cities**: Mongolia fell to **5 / 0 foreign-origin cities**, Rome grew to **17 / 11 foreign-origin cities**, Poland was eliminated, and there was still no winner. War starts/ends changed **12/10→15/12**. Average net Gold rose **6.60→8.53**, technologies fell **17.33→17.00**, and civics rose **14.00→14.17**, but camp response fell **13/17→7/13** and unit action coverage fell **5,894/6,364→5,676/6,114**. Runtime decreased **2,807→2,339 seconds** (16.7%), which does not offset the severe conquest-balance regression.

The experimental run loaded an interim version whose same-turn accepted-peace decrement was corrected only after the simulation had started, so the comparison is not a clean causal estimate of the final counting expression. Even with that caveat, it provides no basis to retain the broader policy: the measured campaign collapsed for Mongolia and opened more wars. Restored the prior all-active-major-war cap. Kept only the benchmark telemetry that records the war's declaring civilization and suzerainty status, so future simulations can distinguish offensive from defensive fronts without changing gameplay. The Domination victory gate remains open.

### Rejected: count all active major wars before target iteration (2026-12-09)

Tested the narrower ID-order correction on the same seed and 240-turn profile, while keeping the existing one-war cap and counting defensive wars. It prevented the civ-loop from undercounting an already-active war against a later-ID opponent, but Mongolia then made **zero recorded city captures** and was itself attacked in all three of its major-civ wars (Rome at turn 127, Sumeria at 177, Byzantium at 230). At turn 240 it had **7 cities / 0 foreign-origin cities**, compared with **16 / 9** in the prior profile; Rome had 11 cities in both, Sumeria survived with 9 cities instead of being eliminated, and Byzantium held 7 instead of 2. Poland was eliminated, for 42 total cities versus 39; neither run had a winner. The candidate had **7 wars started / 5 ended**, average **6.17 cities**, **19.67 Technologies**, **14.83 Civics**, and **17.35 net Gold**; camp response was **9/16** and action coverage **6,206/6,662**, with zero repeated no-op orders. It finished in **1,962 seconds** versus 2,807, but the slower strategic outcome is decisive. Reverted the ordering correction. Keep the new war-origin telemetry; do not change war-count semantics based on this single map. The Domination campaign still needs a strategy that responds to active defensive wars without either freezing conquest or opening unsafe extra fronts.

An instrumented turn-120 replay of the original war counter clarifies what the ordering experiment changed. Rome declared on Sumeria at turn **76**, Poland at **103**, then Mongolia at **115** while its Rome–Poland war was still active. Sumeria declared on Mongolia at **87** and Poland at **118**, the latter on the same turn its war with Mongolia ended. Poland declared on Mongolia at **112** while its war with Rome was active. Mongolia itself had no recorded declaration by turn 120; it was attacked by Sumeria, Poland, and Rome, ended at **5 cities / 6 military units**, and had captured no city. Rome held Warsaw. This trace confirms that the incremental counter's result depends on civ iteration order and permits extra simultaneous fronts, including strong attacks on a third party. The turn-120 benchmark is still just one diagnostic seed. The two alternative cap policies both failed to demonstrate a better 240-turn domination result, so restore the original counter and defer another gameplay change until a multi-seed profile can compare an explicit force-budget strategy.

### Focused validation: end stale domination wars without abandoning sieges (2026-12-09)

Ran a deterministic peace-resolution diagnostic against the current `peaceDeals` implementation. In a 35-turn war where the Domination AI held the opponent's original Capital but had no active siege, it accepted an unconditional peace offer and retained the captured Capital. In the paired state with an active assault on the opponent's city, it kept the war going and rejected the offer. This verifies the two intended branches of the stale-war rule in isolation. It does not establish whole-match stability: the 240-turn Domination run still had no winner, and broader victory, expansion, and cross-seed gates remain unmet.

### Shared Unique Unit resource priority and natural-game follow-up (2026-12-09)

Strategic-resource trade needs now rank missing resources for declared, relevant Unique Units using unlock distance, era distance, the AI's selected goal, and whether the unit is already queued or fielded. This is data-driven across civilization and leader IDs; it does not special-case Keshig or Mongolia. The existing shared acquisition paths remain in use: research the reveal/unlock prerequisites, improve owned copies, buy reachable unowned resource tiles, settle toward resource plots, and import from a civilization with actual surplus.

A generated diagnostic covered **25** declared resource-gated Unique Units across the civilization roster. Every UU resource appeared in its civilization's trade needs. The matching resource ranked first in **24/25** individual-unit checks; Macedon's roster contains both the Iron-requiring Hypaspist and Horse-requiring Hetairoi, so Horses ranked ahead while Iron remained a listed need. A two-turn AI–AI multi-shortage stress simulation then successfully transferred **2 Horses** to a buyer whose initial needs were Iron and Horses. The stress fixture previously hid the tested Horse resource from the parties; it now grants the relevant Strategic Resource reveal technologies to both sides before testing trade. This is a controlled validation of need generation, priority, and transfer, not evidence that natural opponents reliably have surplus.

Replayed the six-major Domination profile on seed **56789** through turn **150**. Mongolia kept **2 improved Horse copies**, researched Stirrups, and queued **1 Keshig**; no Keshig had finished training by the snapshot. Rome fielded **2 Legions**. The match had **29 cities**, **8 wars started / 6 ended**, and **no winner**. Mean cities were **3.83**, Technologies **12.33**, Civics **10.67**, net Gold **8.38**, and unit action coverage **2,409/2,514**, with zero repeated no-op orders. Resource-trade observations included **1 completed Horse transfer**, but also **369 no-stock** and **96 war-blocked** Horse evaluations; Iron had **234 no-stock** and **43 war-blocked** evaluations with no completed imports. This shows the generic resource priority can support a UU's route in a natural match, but the unit was only queued, supplier availability remains poor, and the overall Domination victory gate remains unmet.

### Conditional Cartography research for stranded Settlers (2026-12-09)

Seed **56789** exposed a second expansion case: at turn 150 Korea had **2 cities** and a Settler with no reachable land site. The benchmark's conditional Cartography probe found a legal target at **(43,13)**; the Settler was on a coastal tile and already had Shipbuilding, but the old planner did not pursue Cartography until the empire had twelve technologies. The AI now temporarily probes the same Settler's founding sites with Cartography access and flags the research goal only if that produces a legal reachable site. The flag is tied to that Settler and clears if it gains another target, is removed, the empire reaches its city target, or Cartography is researched.

On the same fixed six-civ Domination seed at turn 120, Korea had **8 technologies**, was researching Mathematics, and had **Cartography as its research goal**; the target remained unreachable pending the prerequisite route. At turn 150, Korea had **9 technologies**, was researching Buttress (**225/300**) toward Cartography, and still had no founded city from that Settler. The whole match had **29 cities**, mean **3.83**, and no winner, the same city total as the preceding turn-150 run without this conditional goal. This verifies correct target-specific research selection but not faster settlement or victory; keep it provisional until a longer follow-up and cross-seed check show the Settler reaches the site without damaging other strategy gates.

The same seed and roster were then continued as a fresh **230-turn** Domination-only match. Korea completed Cartography (its final active research was Square Rigging, which requires Cartography) and founded Jeonju on turn **227**, ending with **3 cities** and no Settlers left on the map. This confirms the conditional route can eventually unlock and use an ocean-reachable founding site. The timing is still poor: Korea had only 2 cities through most of the run and ended with 11 technologies, while Rome and Mongolia had 19 each. Across all six majors the run ended at **40 cities** (**5.83 average**), **16.50** technologies, **14.17** Civics, and **10.63** net Gold; **5/6** majors had positive net Gold, but only **4/6** had at least three population-2+ cities. There were **15** war declarations and **10** wars ended; Rome held Warsaw and Uruk at different points, but ownership changed during the run and no Domination victory occurred by turn 230. The shared UU planner fielded **2 Keshigs for Mongolia** and **2 unique units for Byzantium**; Sumeria had a War Cart queued, while Rome's Legion was obsolete and Poland/Korea had not unlocked their UUs. This is evidence that the data-driven planner reaches more than one civilization's unique package, though it does not demonstrate equal success across the roster. The follow-up validates eventual settlement and multi-civ UU deployment, not reliable expansion or a win. Broader multi-seed acceptance remains open.

### Simulation performance profile (2026-12-09)

A V8 CPU profile of the six-major/six-city-state Prince Domination seed **56789** found two repeat costs. Combat's Qhapaq Ñan portal check was scanning the whole map for every ordinary melee attack candidate, even when the attacking civilization did not own that unique improvement. The check now first verifies the attacker's civilization data. The profile also showed repeated rebuilding of the same empire-wide worked-tile assignment map for every city inside `civYields`; that function now builds it once per owner and reuses it for the whole yield calculation.

On the same seed and 40-turn profile, the intermediate build took **29.45 seconds** and the optimized build took **22.61 seconds** (**23.2% faster**). The benchmark state matched: **17 cities**, no winner, **281/281** unit actions, and identical city, technology, civic, Gold, Settler, and camp metrics. The CPU profile still points to repeated `cityStats`/`tileYields` calculations outside the `civYields` batch, plus pathfinding, as likely next hotspots. This is a short-run measurement; it does not yet demonstrate a late-game speedup or a browser-rendering improvement.

The remaining citizen-work scan was then narrowed from filtering every owned tile once per city to checking the city's 37 possible work plots, using the already-built owner-tile lookup. On the same non-profiled 40-turn run, elapsed time fell from **22.61 to 21.19 seconds** (**6.3% faster**); all reported AI outcome and action metrics stayed identical. The combined measured change is **28.0% faster** than the 29.45-second intermediate run. More of `cityStats`, `tileYields`, and pathfinding remains to profile at later turns before estimating end-game impact.

An extended run on that optimized build reached turn **70** in **67.06 seconds**. It ended with **22 cities**, **2.67 cities per major**, **636/636** unit actions, and no winner or major war. Per-ten-turn intervals grew from roughly **4–5 seconds** early to **18 seconds** for turns 61–70. This confirmed that state growth still increases simulation cost.

`cityStats` now stops citizen allocation after computing the requested city's work tiles; it still processes all cities' manual locks first so locked assignments keep their global priority. Replaying the same turn-70 seed took **59.89 seconds**, **10.7% faster** than 67.06 seconds. All reported game results matched exactly, including each major's city count, **636/636** unit actions, and no winner or major war. This confirms the speedup at a larger state size without a measured behavior change for this seed; cross-seed and later-game verification remain open.

The same optimized logic reached turn **100** on seed **56789** in **129.94 seconds** with **31 cities**, **4.17 average cities per major**, **1,084/1,085** unit actions, and no winner. Two wars began at turns **80** and **90**, with no city captures by turn 100. This extends the performance observation into a larger game state and exposes a separate Domination issue: the AIs choose wars and issue assault/siege actions, but those campaigns have not yet captured a city in this seed.

Rejected a `WeakMap` cache for active mountain portals. Two same-seed turn-70 replays with the cache took **64.30** and **67.90 seconds**, slower than the 59.89-second uncached run; sequential runtime drift prevents a clean causal estimate, and these measurements do not justify adding invalidation complexity. Restored the uncached portal scan. Portal lookup remains a possible optimization, but only with a controlled A/B benchmark that accounts for run-order and host-load variance.

The exact rejected cap correction was independently rechecked on seed **56789** at 120 and 230 turns, plus seeds **12345** and **23456** at 120 turns. The cap behaved as designed across all three short traces: no civilization initiated a new major war while one was already active. Its paired 230-turn outcome was still weak: **6** wars started / **5** ended, **3** city ownership changes, and only Warsaw's original Capital was captured; Poland was eliminated, but no Domination victory occurred. The pre-correction run had **15** starts / **10** ends and **10** city ownership changes (including captures of Warsaw and Uruk), with no victory. Post-correction averages were **5.83** cities, **19.17** technologies, **14.67** civics, and **10.63** net Gold; only **3/6** majors had positive net Gold. The fix did not earn its conquest tradeoff. The source was restored to the incremental counter; keep the failed experiment as evidence and develop a force-budget strategy before changing this policy again.

### Domination front and target diagnostics (2026-12-09)

Instrumented capital strikes and repeated seed **56789** to turn 140. Rome's Portugal war began at turn **101**. In the prior candidate it accepted a 117-Gold peace offer at turn **131**, despite units standing one hex from Lisbon; the stale-war detector required city damage and missed attackers approaching a fully healed city. Siege pressure now also counts military units within four hexes of an original Capital (three for other cities), so Rome rejected that offer and the war remained active through turn 140. This stopped the premature peace, but Rome still captured no city by turn 140.

The strike trace exposed a second targeting error: the Domination capital selector was treating City-State capitals such as **Mitla** and **Nalanda** as required objectives, although the victory rule only counts major civilizations' original Capitals. The selector and peace-goal capital count now exclude City-State original owners. On the paired seed through turn 140, Rome's recorded capital strikes targeted Lisbon; two heavy-chariot strikes dealt predicted **34** and **30** City damage, but reduced that unit from 100 to 44 HP and did not lead to a capture. The ranged-unit trace found Catapults traversing approach paths with costs as high as **37 Movement** while city HP regenerated, and no Catapult strike was recorded by turn 140. Domination war readiness was tightened to require two city-capturing units and one siege unit within eight hexes of the target. A first attempt at the distance gate alone prevented all wars through turn 140 because rally logic only staged a generic three-unit force; that candidate was rejected. Rally staging now explicitly tracks two capturers plus one siege unit. In the turn-160 replay this produced a Rome–Mongolia war at turn **124** with estimated field strength **191 vs. 75**, and a Portugal–Mapuche war at turn **157**; neither front had captured a city by turn 160. Rome's Catapult dealt **31** damage once, then held fire when predicted enemy-unit retaliation exceeded its 52 remaining HP. This shows improved preparation, not a victory. These traces are from one shared-goal stress seed, not per-civilization victory evidence. The Domination gate remains failed pending tactical improvements and cross-seed, per-civ validation.
### Provisional: scale Domination city-capturer composition with army size (2026-12-11)

The baseline force builder stops forcing melee/city-capturing units after two are
fielded. The first shared alternative counted queued capturers and targeted 30%
of projected total military size (minimum 2, maximum 5) for any civilization
whose selected victory goal is Domination. This first version included naval
units and Scouts in the denominator; the land-force correction below supersedes
that composition calculation. The role checks use unit metadata and never name
a civilization or unique unit.

On paired 150-turn seed **23456** with Rome, Mongolia, Zulu, Scythia, Macedon,
and Gran Colombia, the candidate recorded **6 city captures including 2 original
Capitals**, versus **4 captures including 1 Capital** in the baseline. Rome
finished with 11 cities and 21 military units in the candidate, compared with
10 cities and 26 military units in the baseline. The candidate had higher mean
net Gold but slightly fewer mean cities, technologies, and civics across the
full roster. Neither run produced a winner.

On paired 120-turn seed **56789** with the same roster, both versions captured
the same two original Capitals (Rome and Zulu). The candidate captured them on
turns **85 and 105**, versus **86 and 112** in the baseline; neither run won.
The candidate averaged 3.67 cities, 10.83 technologies, and 9.17 civics, versus
3.50, 11.33, and 9.33 in the baseline. Net Gold was 8.92 versus 8.43. These
two pairs suggest somewhat faster capital capture, with mixed economy/research
and no demonstrated win-rate improvement. Keep the composition rule
**provisional**; expand to more seeds and track capital captures, capture timing,
war success, and victory outcomes before accepting it as reliable.

The third paired seed, **67890** through turn 120, also produced one Capital
capture in each version, but the baseline captured Rome's Capital on turn 102
after first taking Antium, while the candidate captured Mongolia's Capital on
turn 115. The candidate had 3.83 average cities, 11.33 Technologies, and 9.67
Civics, versus 3.17, 10.17, and 9.00 in the baseline; both had approximately
8.9 net Gold. Across the three pairs, the candidate recorded **5 original
Capital captures and 9 total city captures**, compared with **4 Capitals and 8
cities** in the baseline. All six runs ended without a winner. This is a small,
mixed-scenario signal, not yet a reliable victory-rate improvement; continue
paired seeds and extend promising campaigns beyond turn 120.

On paired seed **13579** through turn 120, the baseline captured only Aigai and
no Capital. The candidate captured five cities, including Zulu's Capital
Ulundi on turn 113; Rome finished with seven cities, including three foreign
cities, compared with four Roman cities and no foreign cities in the baseline.
The candidate had higher mean Technologies and Gold, but lower mean cities,
Civics, and population-2+ cities. Neither run won. On paired seed **24680**,
the baseline captured Ulundi and Nobamba from Zulu, while the candidate captured
no cities and declared two wars versus four in the baseline. The candidate had
lower mean Technologies and Gold, the same mean cities and Civics, and more
majors with three population-2+ cities. Neither run won. Across all six seed
pairs, the candidate has **6 original Capital captures and 14 total city
captures**, versus **5 Capitals and 11 cities** in the baseline. On paired seed
**97531**, neither version captured a city by turn 120; the candidate had more
mean Technologies but less Gold, fewer wars, and fewer successful nearby-camp
responses. The candidate failed to capture a city in two of six seeds, while
the baseline failed in one of six. All twelve 120-turn games remain winless. The
aggregate capture lead is small and noisy, with mixed changes to war frequency,
Gold, research, and camp response; keep the rule provisional and continue
testing rather than calling it a reliable improvement.

### Extended paired Domination result (2026-12-11)

To determine whether a 120-turn capture lead could turn into an actual win, ran
seed **112233** on a 32x22 Prince map with only Domination enabled and the same
four-major roster (Aztec, Mongolia, Zulu, Macedon), once with the 30% capturer
target and once with the two-capturer baseline. The candidate's Mongolia won on
turn **178** after capturing Zulu's Capital Ulundi (turn 134), eliminating
Zulu, taking Aztec's Capital Tenochtitlan (turn 169), then Macedon's Capital
Pella (turn 178). Mongolia held 15 cities, including 9 foreign-origin cities,
and fielded 3 Keshigs, 8 Horsemen, and 13 Archers at the final snapshot.

The baseline reached turn **250** without a winner. Its three city ownership
changes included Zulu taking Aztec's Capital; Mongolia captured only one
secondary city and held no foreign Capital at the end. The candidate made nine
captures and took all three rival Capitals. This same-seed comparison is strong
evidence that the role-based composition change can turn a campaign into a
Domination victory in this roster. It remains one long paired seed: repeat on
different maps, roster orders, and opponents before concluding that it improves
reliable win rate across civilizations. The preceding twelve 120-turn runs
were winless; those shorter horizons did not reach this campaign outcome.

### Land-force denominator and capital-siege compensation follow-up (2026-12-11)

The 350-turn seed **223344** trace showed the total-force denominator was
misleading: Aztec fielded 10 Quadriremes and 9 Scouts, which inflated the
capturer target despite those units being unable to capture an inland Capital
or cities at all. The chooser also included those units in its ranged/melee
shares. Updated all three composition ratios to use land combat units only,
excluding naval units, Scouts, and Support units. The same seed/roster reached
turn 350 without a winner. Macedon held Zulu's Capital Ulundi and captured
Mongolia's Capital Karakorum on turn **332**; Aztec held secondary Mongolian
cities but no Capital. Compared with the total-force candidate at turn 350,
which had Aztec holding Ulundi and Pella but not Karakorum, this shifts the
campaign toward a different Capital set rather than completing the victory.
Mean net Gold was **12.82** versus **3.80**, while nearby barbarian responses
fell from **35/51** to **24/41**; cities averaged 6 in both runs. This is a
meaningful role-composition correction with mixed campaign outcomes, not yet a
win-rate pass.

Replayed seed **112233** with the current land-force composition and
capital-value peace compensation. Mongolia won Domination on turn **234** after
taking Zulu's Capital on turn 142, Macedon's on turn 171, and Aztec's on turn
234. Mongolia fielded **3 Keshigs** and **10 Trebuchets** at the end. This is a
second successful execution of the same seed under a revised candidate; the
earlier total-force version won that seed on turn 178. The revised candidate
therefore preserves a real Domination win but is 56 turns slower on this map.
The independent rotated seed 223344 remains winless through turn 350, so
victory reliability across seeds and nations remains unproven.

### Domination readiness minimum: reordered seed follow-up (2026-12-11)

Tested an absolute land-force readiness floor on the independent reordered
roster Zulu, Macedon, Mongolia, Aztec (seed **445566**, Prince, 32x22,
Domination-only) through turn **300**. The game had no winner. Mongolia waited
until turn **196** to declare against Zulu, with 7 cities, estimated land
strength **279.5**, four city-capturers, and five ranged/siege units against
Zulu's strength **203.5** and four capturers. This avoids the earlier turn-109
declaration with only four Mongolian units, but did not ensure the force could
survive the multi-front game: Aztec declared on Mongolia at turn **246** with
estimated strength **308.5** against Mongolia's **107.5**, and Mongolia ended
at 2 cities with no foreign cities. Zulu held 11 cities (4 foreign-origin),
Macedon 9, and Aztec 7; none had captured the remaining required set of
Capitals. This is evidence that delaying a weak opening invasion helps the
declaration threshold, but the new minimum alone fails as a conquest solution
and may expose Mongolia to losing the defensive race. Keep it provisional and
investigate force sustainment, threat response, and simultaneous-front
management before treating it as an improvement.

### Siege-aware Domination force: reordered seed follow-up (2026-12-11)

The next candidate adds siege-unit production priority and requires a siege
unit at the staging line when one is already trainable. On the same seed and
roster, Mongolia captured Zulu's secondary city KwaDukuza at turn **232**
(later lost and recaptured it), then captured Ulundi at **285** and made peace
with Zulu at **294**, retaining the Capital. It declared against Aztec at
**297**, took Tenochtitlan at **315**, and held **16 cities**, including **7
foreign-origin cities**, at turn 350. Aztec was reduced to one city. Mongolia
had **75 Domination progress**, so Macedon's original Capital remained the
final required objective; there was still no winner. The turn-196 opening
force was unchanged and had no siege unit, showing that siege readiness was
not yet available at that point; later the army fielded **7 Trebuchets**.
This is a strong single-seed improvement over the prior candidate that lost
Mongolia's Capital and ended with two cities, but it is not a completed victory
or a reliable cross-seed result. Continue the same campaign to test switching
from the depleted Aztec front to the remaining Macedonian Capital.

### Reachable staging-ring ranking: campaign continuation (2026-12-11)

Rally diagnostics at turn **360** showed why Mongolia did not advance on
Macedon's remaining Capital after eliminating Aztec in the prior candidate:
the rally target was Macedon, the Capital was **25** hexes from Mongolia's
Capital, the field-strength ratio was **1.70**, and Mongolia had **9** city
capturers but **0** within the fixed 12-hex staging radius. The old path search
tested only the 24 ring tiles closest to the enemy city, which could fill the
search window with inaccessible approaches. Re-ranked that bounded set using
both source-to-tile and tile-to-city distance. In the paired seed 445566 run,
recorded `gather-for-domination-no-reachable-path` decisions fell **41→3** by
turn 360; Mongolia prepared an additional Macedonian front at turn **254** and
declared on Aztec at **261**. It took Ulundi and Tenochtitlan, but also lost
Ulundi temporarily to Macedon and took 3 secondary cities before turn 360.
At turn 400 there was still no winner: Mongolia had **75 Domination progress**,
13 cities and 5 foreign-origin cities, while both Macedonian and Aztec wars
had ended without Pella being captured. The reranking repairs a real path
selection failure but its current aggressive multi-front behavior has not
improved the final victory result; do not treat it as accepted until the
front-selection and force-loss regressions are addressed.

### Keep the unresolved Capital as the active war objective (2026-12-11)

The turn-400 replay showed a second-front delay of 15 turns was not enough: the
Macedonian front still held Pella when the AI opened the Aztec front, and the
Macedonian war ended without its Capital. Tightened Domination coordination so
an active war against a civilization that still owns a required original
Capital blocks a new offensive front until that Capital is captured or the
front ends. Replaying seed **445566** through turn **400** captured Ulundi at
**251**, then Macedon's secondary cities Philippi (**263**), Amphipolis
(**269**), Olynthus (**279**), Thessalonica (**299**), and Aigai (**322**),
before taking Pella at **332** and eliminating Macedon by **356**. Mongolia
ended with **18 cities** and **10 foreign-origin cities**, compared with 13
and 5 under the unrestricted path-ranking candidate. It still had only **75
Domination progress** and no winner because Aztec's original Capital remained
uncaptured; Mongolia had not declared on Aztec by turn 400. This is a strong
single-seed correction to abandoned capital fronts, not a complete victory.
The next diagnosis must identify why the post-Macedon Aztec campaign does not
start despite Mongolia's large army.

### AI work checkpoint before requested pause (2026-12-11)

The requested final rally-diagnostics replay completed at turn **400**. The
previous sentence's description is refined by that snapshot: Mongolia has
already selected Aztec as its next rally target and began staging at turn
**393**. It has **28** land units, **10** city-capturers, **4** capturers within
12 hexes of Aztec's Capital, and a field-strength ratio of **2.86**. The
nearest siege unit is still **15** hexes from that Capital, so the current
trainable-siege readiness check is the remaining observed gate. No victory had
occurred by turn 400. The AI work is paused here at the user's request; do not
continue tuning, benchmarking, or claiming a Domination win until the user
resumes that work. Current uncommitted AI edits are in `src/game/ai.ts` and
`src/game/peaceDeals.ts`; the benchmark and experiments are recorded in this
file. The last tested build passed `npm run build` before the capital-front
400-turn replay.
