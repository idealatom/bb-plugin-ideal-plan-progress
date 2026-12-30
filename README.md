# Ideal Plan Progress

A [bb](https://getbb.app) plugin that shows which step of a long task your agent is on, in one thin line above the message box.

<picture>
  <source media="(prefers-color-scheme: light)" srcset="screenshots/bar-light.jpg">
  <img alt="A line of six named steps above bb's message box: two are done, the third is in work and shows a running clock" src="screenshots/bar-dark.jpg">
</picture>

## Install

```sh
bb plugin install https://github.com/idealatom/bb-plugin-ideal-plan-progress
```

Agents learn about it when their session starts, so try it in a new thread. If you have Plan Progress, turn it off, or you'll
have two bars.

## What it does

- **Steps have names and times.** A finished step shows how long it took, the one in work has a running clock. The clock stops
  while the agent waits for your next message.
- **You see why it stands still.** The agent waits for you, the turn stopped halfway, or it failed.
- **It ends by itself.** The steps close up into one green line with the total time. The line stays until you have seen it, then
  makes room.
- **It shows up only when it helps.** Questions and small fixes get no bar.

![The same line in five states: running, waiting for you, paused, failed and done](screenshots/states.jpg)

Point at a step to read a long name in full. The cross at the right end hides the line until the agent's next step.

## What it costs

No request an agent makes is small, because the model reads the whole conversation again each time. So the bar is built to need
no requests of its own.

- The agent sends its progress along with the work, in the same request.
- It never has to report that it finished, paused or failed. bb already knows.
- There are no reminders.
- A thread without a bar pays about 90 tokens for the instruction. Agents that load all their tools up front add about 190 for
  the tool itself.

## Limits

- The agent moves the bar. If it skips a call, the bar lags until the next one.
- A turn that ends before the last step is shown as paused, even if the agent has done everything and forgot to say so.
- It has been tried with Claude Code. Other agents get the same tool and instruction.

## How it works

- `server.ts` gives agents the `progress_bar` tool and follows bb's thread events: a turn that starts, ends, stops or fails.
- `plan.ts` holds the rules: what counts as done, and when the clock runs.
- `app.tsx` and `app.css` draw the line in the colors of your bb theme.

A plan is stored with its thread and goes away with it.

## Development

```sh
npm install
npm run typecheck
npm test
bb plugin install .
bb plugin dev
```

## Credits

Based on [Plan Progress](https://github.com/mrsu-smirnov/bb-plugin-plan-progress) by Yuri Smirnov, which follows
[plan-progress](https://github.com/zycck/claude-mods) by zycck. Both are under the MIT license.

## License

[MIT](LICENSE)
