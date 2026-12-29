"""The measures of the three exams (tools/location/exams/exam.py) on made-up rows, and the scorecard the exams wrote.
No network, no place list: the exams themselves are run by hand (see the top of exam.py)."""
import json, os, sys
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools", "location", "exams"))
import exam

checks = []
def c(name, ok, detail=""): checks.append((name, bool(ok), detail))

# Exam 1: four spots, three kinds. Kind 2 opened twice and is named first once and last once.
scores = np.array([[.9, .5, .1, .0], [.1, .9, .5, .0], [.0, .1, .5, .9], [.9, .5, .1, .0]])
got = exam.top3(scores, np.array([0, 1, 3, 3]))
c("the kind that opened counts when it is among the first three", got["all"] == 75.0, got)
c("each kind counts equally, however many of it opened", got["each_kind_equal"] == round(100 * (1 + 1 + .5) / 3, 1), got)

# Exams 2 and 3: 300 shops in one group; the rule's riskiest third closes four times as often as its safest.
risk = np.arange(300.); shut = np.zeros(300, bool); shut[[0, 1, 2, 3, 4]] = True; shut[200:220] = True
one = np.zeros(300, int)
t = exam.thirds(risk, shut, one)
c("the safest and the riskiest third are compared", t["safest_third"] == 5.0 and t["riskiest_third"] == 20.0 and t["times"] == 4.0 and t["rows"] == 300, t)
c("four times as often passes, and a rule the wrong way round does not", exam.passed(t, "times") and not exam.passed(exam.thirds(-risk, shut, one), "times"))
c("a rule that says the same of every shop cannot be scored", exam.thirds(np.ones(300), shut, one)["times"] is None and not exam.passed(exam.thirds(np.ones(300), shut, one), "times"))
# Busy places are watched more. A rule that only knows how busy a place is must not look good.
busy = np.r_[np.zeros(300), np.ones(300)]; marked = np.r_[np.arange(300) % 50 == 0, np.arange(300) % 5 == 0]
alone = exam.thirds(busy, marked, np.zeros(600, int)); held = exam.thirds(busy, marked, busy.astype(int))
c("busyness alone looks like skill until busy places are held equal", alone["times"] >= 5 and held["rows"] == 0, (alone, held))
c("a small group is left out", exam.thirds(risk[:30], shut[:30], one[:30])["rows"] == 0)

b = exam.bands(np.array([5., 1, 3, 9, 7, 2, 8, 4]), np.array([0, 0, 0, 0, 1, 1, 1, 1]), 2)
c("bands are cut inside each chain or kind", [int(x) for x in b] == [1, 0, 0, 1, 1, 0, 1, 0], [int(x) for x in b])
c("ranks run from 0 to 1 and ties share a place", list(exam.rank01(np.array([3., 1, 2]))) == [1, 0, .5] and list(exam.rank01(np.array([1., 1, 2]))) == [.25, .25, 1])
c("the pass marks are the ones the owner was told", exam.PASS_TOP3 == 32.0 and exam.PASS_TIMES == 2.0)

# The scorecard as the exams wrote it.
with open(os.path.join(os.path.dirname(os.path.abspath(exam.__file__)), "scorecard.json")) as f: card = json.load(f)
c("the scorecard holds the three exams", all(k in card for k in ("opened", "chains", "later")) and card["places"] > 500000)
c("every exam scores the report's rule before and after the change, and the lessons", all({"report", "report_now", "lessons", "learned"} <= set(card[k]["rules"]) for k in ("opened", "chains", "later")))
c("a pass on the card is what the numbers say", all(card[k]["passed"][r] == exam.passed(v, "top3" if k == "opened" else "times") for k in ("opened", "chains", "later") for r, v in card[k]["rules"].items()))
c("the card warns that these are not odds", "never odds" in card["note"])
c("the place list itself is not in the repository", not os.path.exists(os.path.join(os.path.dirname(os.path.abspath(exam.__file__)), "places-ph.parquet")) or "places-ph.parquet" in open(os.path.join(os.path.dirname(os.path.abspath(exam.__file__)), ".gitignore")).read())

bad = [x for x in checks if not x[1]]
for name, ok, detail in checks: print(("ok   " if ok else "FAIL ") + name + ("" if ok else "  " + str(detail)))
print(f"{len(checks) - len(bad)}/{len(checks)} passed")
sys.exit(1 if bad else 0)
