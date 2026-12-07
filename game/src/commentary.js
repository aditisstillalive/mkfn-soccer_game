// The match ticker: turns the events a step emits (goals, shots, saves, fouls, cards, corners,
// the whistle) into short dated lines the HUD scrolls, and a headline for the goal banner.

const KEEP = 5;

/** Add a line, keeping only the last KEEP. */
export function pushLine(ticker, line) {
  ticker.lines.push(line);
  if (ticker.lines.length > KEEP) ticker.lines.shift();
}

export function createTicker() {
  return { lines: [], headline: null };
}

function surnameOf(player) {
  return player ? player.surname : '';
}

/** Add a line for each event worth reporting; `minute` is the match clock in minutes. */
export function reportEvents(ticker, events, minute) {
  const stamp = `${Math.min(120, Math.floor(minute) + 1)}'`;
  for (const event of events) {
    let text = null;
    let tone = 'plain';
    switch (event.type) {
      case 'goal':
        text = event.ownGoal ? `OWN GOAL — ${surnameOf(event.scorer)} turns it in` : `GOAL! ${surnameOf(event.scorer)} scores for ${event.club.short}`;
        tone = 'goal';
        ticker.headline = { text: event.ownGoal ? 'OWN GOAL' : 'GOAL!', sub: `${surnameOf(event.scorer)} ${stamp}`, club: event.club, time: 0 };
        break;
      case 'save':
        text = `Save! ${surnameOf(event.player)} denies ${surnameOf(event.shooter)}`;
        break;
      case 'woodwork':
        text = `Off the woodwork! ${surnameOf(event.player)} so close`;
        tone = 'hot';
        break;
      case 'miss':
        text = `${surnameOf(event.player)} fires wide`;
        break;
      case 'foul':
        text = `Foul by ${surnameOf(event.player)}${event.penalty ? ' — PENALTY!' : ''}`;
        tone = event.penalty ? 'hot' : 'plain';
        break;
      case 'card':
        text = `Yellow card: ${surnameOf(event.player)}`;
        tone = 'card';
        break;
      case 'corner':
        text = `Corner to ${event.club.short}`;
        break;
      case 'sub':
        text = `Sub ${event.club.short}: ${event.on.surname} on for ${event.offName}`;
        tone = 'sub';
        break;
      case 'whistle':
        text = event.label;
        tone = 'whistle';
        break;
      default:
        break;
    }
    if (text) {
      pushLine(ticker, { stamp, text, tone });
    }
  }
}
