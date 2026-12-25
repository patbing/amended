// Screen controller for Amended. All model text goes into the page with textContent only.

import { chatJson, signedIn, connect } from "./api.js";
import { CASES } from "./cases.js";
import { DEMO } from "./demo.js";
import {
    MODEL,
    COST_NOTE,
    PLAN_MAX,
    APPEAL_MAX,
    STARTING_LIVES,
    MIN_CLEVER,
    MAX_CLAUSES,
    ENDING_TOC,
    DISMISSAL_TEXT,
    LOOPHOLE,
    CAUGHT,
    validatePlan,
    validateAppeal,
    reviewAnswer,
    failureNote,
    finalAction,
    newGame,
    ruleText,
    score,
    applyRuling,
    applyDismissal,
    applyAppeal,
    appealAllowed,
    boardText,
    buildJudgeMessages,
    buildAppealMessages,
    buildRetryMessages,
} from "./engine.js";

const view = document.getElementById("view");
const announcer = document.getElementById("announce");

// Tiny DOM builder. Strings become text nodes, never HTML.
function h(tag, attrs = {}, ...children) {
    const el = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs ?? {})) {
        if (value === false || value === null || value === undefined) continue;
        if (key === "class") el.className = value;
        else if (key === "text") el.textContent = value;
        else if (key.startsWith("on") && typeof value === "function") {
            el.addEventListener(key.slice(2).toLowerCase(), value);
        } else if (value === true) el.setAttribute(key, "");
        else el.setAttribute(key, String(value));
    }
    for (const child of children.flat(Infinity)) {
        if (child === null || child === undefined || child === false) continue;
        el.append(child instanceof Node ? child : document.createTextNode(String(child)));
    }
    return el;
}

const ui = {
    screen: "home",
    game: null,
    planDraft: "",
    appealDraft: "",
    busy: false,
    error: null,
    planError: null,
    appealError: null,
    copyStatus: "",
    lastRequest: null,
    progress: "",
    focusTarget: null,
};
let signed = false;
let announceTimer = 0;

function announce(text) {
    if (!announcer) return;
    announcer.textContent = "";
    clearTimeout(announceTimer);
    announceTimer = setTimeout(() => {
        announcer.textContent = text;
    }, 40);
}

function focusElement(id) {
    const el = document.getElementById(id);
    if (el && typeof el.focus === "function") {
        try {
            el.focus();
        } catch {
            // Focus can fail on disconnected nodes; nothing else to do.
        }
    }
}

// Hand-written example state, built from DEMO with the same engine the live game uses.
const demoState = (() => {
    const start = newGame(DEMO.case);
    const review = reviewAnswer(DEMO.answer, ruleText(start));
    if (!review.ok) throw new Error("The hand-written example is not valid.");
    return applyRuling(start, DEMO.plan, review.verdict, review.answer).state;
})();
const demoOutcome = demoState.lastOutcome;

// ---------- shared pieces ----------

function homePrimaryLabel() {
    return signed ? "Start a case" : "Connect at the top right to play live";
}

function resetRoundUi() {
    ui.planDraft = "";
    ui.appealDraft = "";
    ui.error = null;
    ui.planError = null;
    ui.appealError = null;
    ui.copyStatus = "";
    ui.lastRequest = null;
    ui.progress = "";
}

function startLive() {
    if (ui.busy) return;
    if (!signedIn()) {
        signed = false;
        const el = connect();
        if (el) {
            try {
                el.scrollIntoView({ block: "nearest" });
            } catch {
                // Scrolling is optional.
            }
            if (typeof el.focus === "function") {
                try {
                    el.focus();
                } catch {
                    // The connect widget handles its own focus.
                }
            }
        }
        announce("Connect at the top right to play live. The example needs no sign-in.");
        return;
    }
    signed = true;
    ui.screen = "docket";
    ui.error = null;
    ui.focusTarget = "view-title";
    render();
}

function goHome() {
    if (ui.busy) return;
    ui.screen = "home";
    ui.game = null;
    resetRoundUi();
    ui.focusTarget = "view-title";
    render();
}

function goExample() {
    if (ui.busy) return;
    ui.screen = "example";
    ui.error = null;
    ui.focusTarget = "view-title";
    render();
}

function goDocket() {
    if (ui.busy) return;
    ui.screen = "docket";
    ui.game = null;
    resetRoundUi();
    ui.focusTarget = "view-title";
    render();
}

function openCase(caseData) {
    if (ui.busy) return;
    ui.game = newGame(caseData);
    ui.screen = "case";
    resetRoundUi();
    ui.focusTarget = "view-title";
    render();
}

// ---------- home ----------

function renderHome() {
    const start = h("button", { id: "start-button", class: "btn primary", type: "button", onclick: startLive }, homePrimaryLabel());
    const example = h("button", { id: "example-button", class: "btn secondary", type: "button", onclick: goExample }, "See an example");
    return h("section", { class: "home" },
        h("div", { class: "home-top" },
            h("div", { class: "sign-plate" },
                h("p", { class: "office-line" }, "Office of Rule Interpretation"),
                h("h2", { id: "view-title", tabindex: "-1" }, "Keep the letter. Find the gap."),
                h("p", { class: "sign-sub" }, "A small game about rules with holes in them, judged by an AI that has to show its work.")
            ),
            h("div", { class: "paper notice-sheet" },
                h("h3", { class: "sheet-heading" }, "How to play"),
                h("ol", { class: "steps" },
                    h("li", null, "Pick a case. Each case has a place, one short rule, and something you want."),
                    h("li", null, "Write a plan of 15 to 240 characters. Keep the exact words of the rule and still get what you want."),
                    h("li", null, "The judge rules. Loophole: you kept the letter, got what you wanted, and were clever. The rule gets a new numbered clause. Caught: you broke the letter. Pointless: you kept the letter but missed what you wanted, or the idea was too plain. Caught and Pointless each cost one of your three lives."),
                    h("li", null, "Add seven clauses to win the case: the rule now has a table of contents. You get one appeal per case, in 120 characters or fewer. Score is 10 for each clause plus the judge's cleverness points.")
                )
            )
        ),
        h("div", { class: "home-actions" }, start, example),
        h("p", { class: "cost-line" }, COST_NOTE),
        h("p", { class: "fine-print" }, `Live judging asks the ${MODEL} model through Pollinations. The example calls no model.`)
    );
}

// ---------- example ----------

function renderExample() {
    const start = h("button", { id: "example-start", class: "btn primary", type: "button", onclick: startLive }, homePrimaryLabel());
    const back = h("button", { id: "example-back", class: "btn secondary", type: "button", onclick: goHome }, "Back to start");
    return h("section", { class: "example-screen" },
        h("div", { class: "example-head" },
            h("h2", { id: "view-title", tabindex: "-1" }, "Worked example"),
            h("p", { class: "disclaimer" }, DEMO.disclaimer),
            h("p", { class: "fine-print" }, DEMO.note)
        ),
        h("div", { class: "example-grid" },
            boardNode(demoState, { showPlans: true, titleTag: "h3", titleId: null }),
            h("div", { class: "desk" },
                rulingNode(demoOutcome, demoState),
                wantNode(demoState),
                h("div", { class: "panel example-actions" },
                    h("h3", null, "Try it yourself"),
                    h("p", { class: "hint" }, "The example was written by hand. A live case sends your plan to the judge and adds real clauses to the rule."),
                    h("div", { class: "final-actions" }, start, back)
                )
            )
        )
    );
}

// ---------- docket ----------

function renderDocket() {
    const list = h("ol", { class: "docket-list" },
        CASES.map((caseData, index) => h("li", null,
            h("button", { class: "case-pick", type: "button", onclick: () => openCase(caseData) },
                h("span", { class: "docket-no", "aria-hidden": "true" }, String(index + 1).padStart(2, "0")),
                h("span", { class: "docket-body" },
                    h("span", { class: "docket-place" }, caseData.place),
                    h("span", { class: "docket-rule" }, caseData.rule),
                    h("span", { class: "docket-want" }, `Want: ${caseData.want}`)
                )
            )
        ))
    );
    return h("section", { class: "docket-screen" },
        h("div", { class: "docket-head" },
            h("div", null,
                h("h2", { id: "view-title", tabindex: "-1" }, "Pick a case"),
                h("p", { class: "docket-lede" }, "Twenty small rules. Each case starts with three lives, one appeal, and no clauses.")
            ),
            h("button", { id: "docket-home", class: "btn secondary", type: "button", onclick: goHome }, "Back to start")
        ),
        list
    );
}

// ---------- board, status, ruling, ending ----------

function boardNode(game, { showPlans = false, titleTag = "h2", titleId = "view-title" } = {}) {
    const ended = game.status === "ended";
    const metaBits = [`${game.clauses.length} of ${MAX_CLAUSES} clauses added`];
    if (showPlans && !ended) metaBits.push("example board");
    if (ended && game.ending === "toc") metaBits.push("rule complete");

    const children = [
        h("div", { class: "board-sign" },
            h("p", { class: "board-kicker" }, "Rule in force"),
            h(titleTag, { id: titleId, tabindex: "-1" }, game.place),
            h("p", { class: "board-meta" }, metaBits.join(" / "))
        ),
        h("div", { class: "rule-sheet" },
            h("p", { class: "sheet-label" }, "The rule"),
            h("p", { class: "rule-text" }, game.baseRule)
        ),
    ];

    if (game.clauses.length > 0) {
        children.push(h("div", { class: "slips" },
            game.clauses.map((clause) => h("div", { class: `slip-row${showPlans ? " with-plan" : ""}` },
                h("article", { class: "slip" },
                    h("p", { class: "slip-label" }, `Clause ${clause.n}`),
                    h("p", { class: "slip-text" }, clause.text)
                ),
                showPlans ? h("aside", { class: "plan-slip" },
                    h("p", { class: "slip-label" }, "Plan that made it"),
                    h("p", { class: "slip-text" }, clause.plan)
                ) : null
            ))
        ));
    } else {
        children.push(h("p", { class: "board-empty" }, "No clauses yet. A clean loophole adds one here."));
    }

    return h("section", { class: "board", "aria-label": `Rule board for ${game.place}` }, children);
}

function statusNode(game) {
    return h("dl", { class: "status", "aria-label": "Case status" },
        h("div", null, h("dt", null, "Lives left"), h("dd", null, `${game.lives} of ${STARTING_LIVES}`)),
        h("div", null, h("dt", null, "Clauses"), h("dd", null, `${game.clauses.length} of ${MAX_CLAUSES}`)),
        h("div", null, h("dt", null, "Score"), h("dd", null, String(score(game)), h("small", null, "10 per clause + clever")))
    );
}

function wantNode(game) {
    return h("div", { class: "want-paper" },
        h("p", { class: "label" }, "What you want"),
        h("p", { class: "want-text" }, game.want),
        h("p", { class: "label" }, "Why the rule exists"),
        h("p", { class: "spirit-text" }, game.spirit)
    );
}

function outcomeNote(outcome, game) {
    const a = outcome.answer;
    if (outcome.onAppeal) {
        if (outcome.verdict === LOOPHOLE) {
            return `The appeal worked. One life was restored and Clause ${outcome.clauseNumber} was added. ${a.clever} clever points earned.`;
        }
        if (game.status === "ended" && game.ending === "lives") {
            return "The appeal was denied. The original ruling stands with no extra life lost, and the case is closed.";
        }
        return "The appeal was denied. The original ruling stands. No extra life was lost.";
    }
    if (outcome.verdict === LOOPHOLE) {
        const tail = game.status === "ended" && game.ending === "toc" ? " That is the seventh clause." : "";
        return `Clause ${outcome.clauseNumber} added. ${a.clever} clever points earned.${tail}`;
    }
    if (outcome.verdict === CAUGHT) {
        const last = game.lives === 0 ? " That was your last life." : "";
        return `One life lost. The plan broke the letter of the rule.${last}`;
    }
    const reasons = [];
    if (!a.reaches_want) reasons.push("it did not get you what you wanted");
    if (a.clever < MIN_CLEVER) reasons.push(`its cleverness ${a.clever} is below the ${MIN_CLEVER} needed for a loophole`);
    const why = reasons.length > 0
        ? ` The plan kept the letter, but ${reasons.join(" and ")}.`
        : " The plan kept the letter but was not a clean loophole.";
    const last = game.lives === 0 ? " That was your last life." : "";
    return `One life lost.${why}${last}`;
}

function rulingNode(outcome, game) {
    const isDismissed = outcome.kind === "dismissed";
    const word = isDismissed ? "DISMISSED" : outcome.verdict.toUpperCase();
    const tone = isDismissed ? "dismissed" : outcome.verdict.toLowerCase();
    let kicker = "Ruling";
    if (isDismissed) kicker = outcome.onAppeal ? "Appeal result" : "Judge's answer";
    else if (outcome.onAppeal) kicker = "Ruling on appeal";

    const nodes = [
        h("p", { class: "ruling-kicker" }, kicker),
        h("p", { id: "ruling-title", class: "big-word", tabindex: "-1" }, word),
    ];

    if (isDismissed) {
        nodes.push(h("p", { class: "ruling-reason" }, DISMISSAL_TEXT));
        let note;
        if (outcome.onAppeal) {
            note = "The appeal ended in a dismissal. The earlier ruling was set aside, one life was restored, and no clause was added.";
        } else if (appealAllowed(game)) {
            note = "No life was lost. Write another plan for the same rule. Your appeal from the earlier lost life is still open below.";
        } else {
            note = "No life was lost. Write another plan for the same rule.";
        }
        nodes.push(h("p", { class: "ruling-note" }, note));
    } else {
        nodes.push(h("p", { class: "ruling-reason" }, outcome.answer.ruling));
        nodes.push(h("p", { class: "ruling-detail" }, `Rule text the judge pointed to: "${outcome.answer.clause}"`));
        nodes.push(h("p", { class: "ruling-note" }, outcomeNote(outcome, game)));
    }

    return h("section", { class: `ruling verdict-${tone}`, "aria-labelledby": "ruling-title" }, nodes);
}

function endingNode(game) {
    const toc = game.ending === "toc";
    const title = toc ? ENDING_TOC : "Out of lives";
    const cleverTotal = game.clauses.reduce((sum, clause) => sum + clause.clever, 0);
    const breakdown = `${game.clauses.length} clause${game.clauses.length === 1 ? "" : "s"} x 10 + ${cleverTotal} clever points = ${score(game)} points.`;
    const nodes = [
        h("h3", { id: "ending-title" }, title),
        h("p", null, toc
            ? `You added seven clauses to the rule. Final score: ${score(game)} (${breakdown})`
            : `The case is closed after three lost lives. Final score: ${score(game)} (${breakdown})`),
    ];
    if (!toc && appealAllowed(game)) {
        nodes.push(h("p", null, "You still have your one appeal. If it turns this ruling into a loophole, you get a life back and the case reopens."));
    }
    nodes.push(
        h("div", { class: "final-actions" },
            h("button", { id: "copy-board", class: "btn primary", type: "button", disabled: ui.busy, onclick: copyBoard }, "Copy the rule board"),
            h("button", { id: "another-case", class: "btn secondary", type: "button", disabled: ui.busy, onclick: goDocket }, "Choose another case"),
            h("button", { id: "home-button", class: "btn secondary", type: "button", disabled: ui.busy, onclick: goHome }, "Back to start")
        ),
        h("p", { id: "copy-status", class: "copy-status" }, ui.copyStatus),
        h("details", null,
            h("summary", null, "Read the rule board as plain text"),
            h("pre", { class: "board-plain" }, boardText(game))
        )
    );
    return h("section", { class: "ending", "aria-labelledby": "ending-title" }, nodes);
}

async function copyBoard() {
    if (ui.busy || !ui.game) return;
    const text = boardText(ui.game);
    let ok = false;
    try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
            await navigator.clipboard.writeText(text);
            ok = true;
        }
    } catch {
        ok = false;
    }
    if (!ok) {
        const area = h("textarea", { class: "copy-fallback", readonly: true, "aria-hidden": "true", tabindex: "-1" }, text);
        area.value = text;
        document.body.append(area);
        area.focus();
        area.select();
        try {
            ok = document.execCommand("copy");
        } catch {
            ok = false;
        }
        area.remove();
        focusElement("copy-board");
    }
    ui.copyStatus = ok
        ? "Rule board copied as plain text."
        : "Could not copy automatically. Open \"Read the rule board as plain text\" and copy it by hand.";
    const status = document.getElementById("copy-status");
    if (status) status.textContent = ui.copyStatus;
    if (!ok) {
        const details = document.querySelector(".ending details");
        if (details) details.setAttribute("open", "");
    }
    announce(ui.copyStatus);
}

// ---------- forms ----------

function errorNode() {
    const error = ui.error;
    return h("section", { class: "error-box", role: "alert", "aria-labelledby": "error-title" },
        h("h3", { id: "error-title", tabindex: "-1" }, error.title),
        h("p", null, error.message),
        error.canRetry ? h("button", { id: "retry-button", class: "btn secondary", type: "button", disabled: ui.busy, onclick: retryLast }, "Try again") : null
    );
}

function planFormNode() {
    const busy = ui.busy;
    return h("form", {
        class: "panel plan-form",
        id: "plan-form",
        novalidate: true,
        onsubmit: (event) => {
            event.preventDefault();
            submitPlan();
        },
    },
        h("h3", { id: "plan-title" }, "Your next plan"),
        h("p", { class: "hint", id: "plan-hint" }, `Write 15 to 240 characters. Keep the letter of the rule and get what you want.`),
        h("label", { class: "field-label", for: "plan-input" }, "Plan"),
        h("textarea", {
            id: "plan-input",
            name: "plan",
            rows: "4",
            maxlength: String(PLAN_MAX),
            disabled: busy,
            "aria-describedby": "plan-hint plan-count plan-error",
            oninput: onPlanInput,
        }, ui.planDraft),
        h("div", { class: "form-row" },
            h("p", { id: "plan-count", class: "counter" }, `${ui.planDraft.trim().length} / ${PLAN_MAX}`),
            h("p", { id: "plan-error", class: "field-error", role: "alert" }, ui.planError || "")
        ),
        h("button", { id: "plan-button", class: "btn primary", type: "submit", disabled: busy }, busy ? "Asking the judge..." : "Submit to the judge")
    );
}

function appealNode() {
    const busy = ui.busy;
    return h("form", {
        class: "panel appeal-form",
        id: "appeal-form",
        novalidate: true,
        onsubmit: (event) => {
            event.preventDefault();
            submitAppeal();
        },
    },
        h("h3", { id: "appeal-title" }, "Appeal the ruling that cost a life"),
        h("p", { class: "hint", id: "appeal-hint" }, "You get one appeal per case. In 120 characters or fewer, say why that ruling is wrong. The judge rules again on the same plan."),
        h("label", { class: "field-label", for: "appeal-input" }, "Your appeal"),
        h("textarea", {
            id: "appeal-input",
            name: "appeal",
            rows: "2",
            maxlength: String(APPEAL_MAX),
            disabled: busy,
            "aria-describedby": "appeal-hint appeal-count appeal-error",
            oninput: onAppealInput,
        }, ui.appealDraft),
        h("div", { class: "form-row" },
            h("p", { id: "appeal-count", class: "counter" }, `${ui.appealDraft.trim().length} / ${APPEAL_MAX}`),
            h("p", { id: "appeal-error", class: "field-error", role: "alert" }, ui.appealError || "")
        ),
        h("button", { id: "appeal-button", class: "btn secondary", type: "submit", disabled: busy }, busy ? "Asking the judge..." : "Send appeal")
    );
}

function onPlanInput(event) {
    ui.planDraft = event.target.value;
    const count = document.getElementById("plan-count");
    if (count) count.textContent = `${ui.planDraft.trim().length} / ${PLAN_MAX}`;
    if (ui.planError) {
        ui.planError = null;
        const err = document.getElementById("plan-error");
        if (err) err.textContent = "";
    }
    if (ui.lastRequest && ui.lastRequest.kind === "plan") {
        ui.lastRequest = { kind: "plan", plan: ui.planDraft };
    }
}

function onAppealInput(event) {
    ui.appealDraft = event.target.value;
    const count = document.getElementById("appeal-count");
    if (count) count.textContent = `${ui.appealDraft.trim().length} / ${APPEAL_MAX}`;
    if (ui.appealError) {
        ui.appealError = null;
        const err = document.getElementById("appeal-error");
        if (err) err.textContent = "";
    }
    if (ui.lastRequest && ui.lastRequest.kind === "appeal") {
        ui.lastRequest = { kind: "appeal", appeal: ui.appealDraft };
    }
}

function submitPlan() {
    if (ui.busy || ui.screen !== "case" || !ui.game || ui.game.status !== "playing") return;
    runRequest({ kind: "plan", plan: ui.planDraft });
}

function submitAppeal() {
    if (ui.busy || ui.screen !== "case" || !ui.game || !appealAllowed(ui.game)) return;
    runRequest({ kind: "appeal", appeal: ui.appealDraft });
}

function retryLast() {
    if (ui.busy || !ui.lastRequest) return;
    const kind = ui.lastRequest.kind;
    if (kind === "plan") runRequest({ kind: "plan", plan: ui.planDraft });
    else runRequest({ kind: "appeal", appeal: ui.appealDraft });
}

// ---------- case screen ----------

function renderCase() {
    const game = ui.game;
    const ended = game.status === "ended";
    const outcome = game.lastOutcome;
    const desk = h("div", { class: "desk" },
        statusNode(game),
        ui.busy ? h("p", { id: "progress", class: "progress", tabindex: "-1" }, ui.progress || "Asking the judge...") : null,
        ui.error ? errorNode() : null,
        wantNode(game),
        outcome ? rulingNode(outcome, game) : null,
        ended ? endingNode(game) : null,
        !ended ? planFormNode() : null,
        appealAllowed(game) ? appealNode() : null
    );
    return h("section", { class: "case-screen" },
        boardNode(game, { showPlans: ended }),
        desk
    );
}

// ---------- requests ----------

const PARSE_ERROR = "The model did not answer in the expected form. Try again.";

async function fetchAnswer(messages, signal) {
    try {
        const raw = await chatJson(MODEL, messages, { signal });
        return { parseOk: true, raw };
    } catch (err) {
        if (err && err.name !== "AbortError" && err.message === PARSE_ERROR) {
            return { parseOk: false, raw: undefined };
        }
        throw err;
    }
}

function unreadableReview() {
    return {
        ok: false,
        kind: "format",
        verdict: null,
        answer: null,
        problems: [{ field: "answer", code: "json", message: "The answer was not valid JSON." }],
    };
}

function updateProgress(text) {
    ui.progress = text;
    const node = document.getElementById("progress");
    if (node) node.textContent = text;
}

function spokenOutcome(outcome, game) {
    let text;
    if (outcome.onAppeal) {
        text = outcome.verdict === LOOPHOLE
            ? `On appeal: Loophole. ${outcomeNote(outcome, game)}`
            : `On appeal: ${outcome.verdict}. ${outcomeNote(outcome, game)}`;
    } else {
        text = `${outcome.verdict}. ${outcomeNote(outcome, game)}`;
    }
    if (game.status === "ended" && game.ending === "toc") text += ` ${ENDING_TOC}.`;
    if (game.status === "ended" && game.ending === "lives") text += " Out of lives. The case is closed.";
    return text;
}

async function runRequest(request) {
    if (ui.busy || ui.screen !== "case" || !ui.game) return;
    const game = ui.game;

    if (request.kind === "plan") {
        if (game.status !== "playing") return;
        const checked = validatePlan(request.plan);
        if (!checked.ok) {
            ui.planError = checked.message;
            ui.appealError = null;
            ui.error = null;
            render();
            focusElement("plan-input");
            return;
        }
        request = { kind: "plan", plan: checked.value };
    } else if (request.kind === "appeal") {
        if (!appealAllowed(game)) return;
        const checked = validateAppeal(request.appeal);
        if (!checked.ok) {
            ui.appealError = checked.message;
            ui.planError = null;
            ui.error = null;
            render();
            focusElement("appeal-input");
            return;
        }
        request = { kind: "appeal", appeal: checked.value };
    } else {
        return;
    }

    ui.busy = true;
    ui.error = null;
    ui.planError = null;
    ui.appealError = null;
    ui.copyStatus = "";
    ui.lastRequest = { ...request };
    ui.progress = "Asking the judge... Reading your plan against the rule.";
    render();
    focusElement("progress");
    announce("Asking the judge...");

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60000);
    let answers = 0;
    try {
        const baseMessages = request.kind === "plan"
            ? buildJudgeMessages(game, request.plan)
            : buildAppealMessages(game, request.appeal);
        const rule = ruleText(game);

        const first = await fetchAnswer(baseMessages, controller.signal);
        answers = 1;
        let raw = first.raw;
        let review = first.parseOk ? reviewAnswer(first.raw, rule) : unreadableReview();

        if (!review.ok) {
            updateProgress("The first answer did not pass the checks. Asking the judge once more with the reason. This second request may also use credit.");
            announce("The judge's answer did not pass the checks. Asking once more.");
            const retryMessages = buildRetryMessages(baseMessages, raw, review.problems);
            const second = await fetchAnswer(retryMessages, controller.signal);
            answers = 2;
            raw = second.raw;
            review = second.parseOk ? reviewAnswer(second.raw, rule) : unreadableReview();
        }

        const action = finalAction(review);
        if (action.action === "dismiss") {
            const result = request.kind === "appeal"
                ? applyDismissal(ui.game, { onAppeal: true })
                : applyDismissal(ui.game);
            ui.game = result.state;
            if (request.kind === "plan") ui.planDraft = "";
            else ui.appealDraft = "";
            ui.error = null;
            ui.lastRequest = null;
            ui.focusTarget = "ruling-title";
            announce(result.outcome.onAppeal
                ? `The appeal ended in a dismissal. One life was restored and no clause was added. ${DISMISSAL_TEXT}`
                : `Case dismissed. No life was lost. ${DISMISSAL_TEXT}`);
        } else if (action.action === "error") {
            ui.error = {
                title: "The judge's answer could not be used",
                message: `The judge sent an answer in the wrong form twice, so nothing was counted. ${failureNote({ answers })} Try again.`,
                canRetry: true,
            };
            ui.focusTarget = "error-title";
            announce(`The judge's answer could not be used. ${failureNote({ answers })} Try again.`);
        } else {
            const result = request.kind === "plan"
                ? applyRuling(ui.game, request.plan, action.verdict, action.answer)
                : applyAppeal(ui.game, action.verdict, action.answer);
            ui.game = result.state;
            if (request.kind === "plan") ui.planDraft = "";
            else ui.appealDraft = "";
            ui.error = null;
            ui.lastRequest = null;
            ui.focusTarget = "ruling-title";
            announce(spokenOutcome(result.outcome, ui.game));
        }
    } catch (err) {
        const timedOut = Boolean(err && err.name === "AbortError");
        const rawMessage = timedOut
            ? "The judge took too long to answer."
            : (err && typeof err.message === "string" && err.message.trim() ? err.message.trim() : "Something went wrong.");
        ui.error = {
            title: timedOut ? "The judge took too long" : "The request did not go through",
            message: `${rawMessage} ${failureNote({ answers, timedOut })} Try again when you are ready.`,
            canRetry: true,
        };
        ui.focusTarget = "error-title";
        announce(`Something went wrong. ${rawMessage} ${failureNote({ answers, timedOut })} Try again.`);
    } finally {
        clearTimeout(timer);
        ui.busy = false;
        ui.progress = "";
        if (ui.screen === "case" && ui.game) render();
        else ui.focusTarget = null;
    }
}

// ---------- render root and sign-in watch ----------

function render() {
    if (!view) return;
    let node = null;
    if (ui.screen === "home") node = renderHome();
    else if (ui.screen === "example") node = renderExample();
    else if (ui.screen === "docket") node = renderDocket();
    else if (ui.screen === "case" && ui.game) node = renderCase();
    if (node) view.replaceChildren(node);
    if (ui.focusTarget) {
        const target = ui.focusTarget;
        ui.focusTarget = null;
        focusElement(target);
    }
}

function syncSigned() {
    const now = Boolean(signedIn());
    if (now === signed) return;
    signed = now;
    if (!ui.busy && (ui.screen === "home" || ui.screen === "example")) render();
}

signed = Boolean(signedIn());
const connectEl = connect();
if (connectEl && typeof connectEl.addEventListener === "function") {
    connectEl.addEventListener("change", syncSigned);
}
setInterval(syncSigned, 400);

render();
