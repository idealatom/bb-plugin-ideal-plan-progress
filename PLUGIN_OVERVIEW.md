On a long task, "Working…" says little. This plugin shows which step the agent is on, in one thin line above the message box, and costs next to no tokens.

## What you get

- **Steps with names and times.** A finished step shows how long it took, the one in work has a running clock.
- **The reason it stands still.** The agent waits for you, the turn stopped halfway, or it failed.
- **An ending without cleanup.** The steps close up into one green line with the total time, and the line leaves once you have seen it.
- **Quiet on small tasks.** Questions and small fixes get no bar.

The line takes the colors of your bb theme and fits narrow windows.

## What it costs

No request an agent makes is small, because the model reads the whole conversation again each time. So the agent sends its progress along with the work, in the same request, and never has to report the end, because bb already knows. A thread without a bar pays about 90 tokens for the instruction.

## Good to know

- Agents learn about it when their session starts, so try it in a new thread.
- If you have Plan Progress, turn it off, or you'll have two bars.
- The agent moves the bar, so if it skips a call, the bar lags until the next one.
- No account and no settings.

Based on [Plan Progress](https://github.com/mrsu-smirnov/bb-plugin-plan-progress) by Yuri Smirnov, under the MIT license.
