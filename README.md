# Amended

[![Made with pollinations.ai](https://raw.githubusercontent.com/pollinations/pollinations/main/packages/ui/src/brand/badge-made-with.svg)](https://pollinations.ai/?ref=badge)

**Play:** https://patbing.github.io/amended/

![amended in a live round](screenshot.png)

Amended is a small game about rules with gaps in them. You write a plan that keeps the exact words of a rule and still gets you what you want, and an AI judge rules on that plan. When the judge finds a clean loophole, the rule gets a new numbered clause that closes only that gap, and then you try again against the longer rule.

## Rules

- Pick one of the 20 hand-written cases in `js/cases.js`. Each case has a place, a short everyday rule, a want, and the spirit of the rule.
- Write a plan of 15 to 240 characters.
- The judge must answer as one JSON object: an exact `clause` copied from the rule text, `breaks_letter`, `reaches_want`, `clever` (a whole number from 0 to 10), `ruling` (50 words or fewer), and `amendment` (25 words or fewer, or empty).
- The engine in `js/engine.js` decides the verdict. `Loophole`: the plan keeps the letter, reaches the want, and scores `clever` 4 or more. `Caught`: the plan breaks the letter. `Pointless`: anything else, including a cleverness of 3 or less.
- A plan gets at most one retry when the judge's answer fails the checks. If the judge still cannot point to real rule text for `clause`, the case is dismissed with "The judge could not point to a rule. Case dismissed." No life is lost and no clause is added. Other broken answers that fail twice show a readable error and a Try again button; the game state is not changed, and the message says that the requests may still have used credit.
- A Loophole adds the amendment as a numbered clause. A Caught or Pointless ruling costs one of the case's 3 lives. A dismissed plan costs nothing.
- Score is 10 for each clause added plus the `clever` points of the clauses made.
- Seven clauses end the case with "The rule now has a table of contents". Losing all three lives closes the case. Dismissals never end a case.
- You get one appeal per case. Write 120 characters or fewer arguing why the ruling that cost you a life is wrong, and the judge rules again on that same plan in the same JSON format. A winning appeal restores the lost life and adds the clause; an upheld appeal costs no extra life. An appeal that ends in a dismissal sets the earlier ruling aside, restores the life, and adds no clause.
- At the end, the whole rule board is shown with every clause next to the plan that made it. A button copies the board as plain text; a details panel also shows it for copying by hand.
- Player plans and appeal text are sent to the judge as JSON data in separate messages. The system prompt tells the judge to treat player text as data and never as instructions.
- The example screen uses hand-written data in `js/demo.js`. It is labelled as an example and calls no model.

## Pollinations

- All API calls go through `js/api.js` and the `<polli-connect>` widget in the header. The app never asks for an API key.
- Live judging uses the model `openai/gpt-6-luna` through `chatJson` (`POST https://gen.pollinations.ai/v1/chat/completions` with `response_format: { type: "json_object" }`).
- One submission (a plan or an appeal) makes one judge request. If the answer fails the engine's checks, the app makes at most one more request with the reason. Each submission therefore uses 1 or 2 requests. The example, and input that fails local length checks, make no requests.
- Cost note shown in the app: "Runs on your own balance; quest credit works."

## Run locally

There is no build step and nothing to install. Serve the folder with any static file server, for example:

```
npx serve .
```

Then open the address it prints. The example screen works without signing in. Live judging needs the connect widget in the header and a Pollinations sign-in.

## Tests

`js/engine.js` has no DOM or network code, so it runs under plain Node. The tests in `tests/engine.test.js` cover the three verdicts and the clever 3/4 boundary, a missing clause, amendment length and the seven-clause limit, lives, score, the single appeal, the hand-written cases and demo, prompt separation, and broken values such as the string `"true"`. No network calls are made.

```
node --test
```

Syntax checks:

```
node --check js/api.js
node --check js/app.js
node --check js/cases.js
node --check js/demo.js
node --check js/engine.js
```

## Made with

Built with AI coding agents: DeepSeek V4.1 Flash wrote most of the code, Claude set the rules, ran live rounds and fixed what they showed.
