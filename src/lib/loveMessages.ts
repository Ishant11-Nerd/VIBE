export const LITTLE_LOVE_MESSAGES: readonly string[] = [
  'Thinking of you right now',
  'Sending you the biggest warm hug',
  'You are my favorite notification',
  'Counting down until I see you next',
  'Just a little reminder that you mean the world to me',
  'Hope your day is as bright as your smile',
  'Quick break just to say I adore you',
  'You make ordinary days feel effortless',
  'Miss your face already',
  'Hydration check + forehead kiss',
  'Still smiling about our last conversation',
  'You are literally my favorite person to text',
  'Sending pocket-sized good vibes your way',
  'Warning: random burst of affection incoming',
  'If I could teleport right now I would',
  'Lowkey counting the minutes till we hang out',
  'You crossed my mind and ruined my productivity',
  'Just checking in on my favorite human',
  'No reason, just wanted to say I love you',
  'Wish you were sitting right next to me',
  'Everything feels lighter when I talk to you',
  'Random appreciation post for being you',
  'You still give me butterflies ngl',
  'Daily reminder: I am ridiculously glad you exist',
  'Sending you extra patience for today',
  'Can I steal a hug later?',
  'You + me + food soon, please',
  'My day instantly improves when your name pops up',
  'Take a deep breath, I got your back always',
  'You are stuck with me forever just FYI',
  'Tiny reminder that you are deeply loved',
  'Saw something today that instantly reminded me of you',
  'Honestly, you make everything way more fun',
  'Do not forget to eat something good today',
  'I hope something small makes you laugh today',
  'Forever grateful we ended up in each other’s lives',
  'Sending zero-pressure cozy vibes right now',
  'Nobody gets me the way you do',
  'You are worth every single late-night text',
  'One text from you fixes half my mood',
];

/**
 * Picks a random Love Mode message while avoiding consecutive or frequent repeats
 * using a bounded sliding history window.
 */
export function pickNonRepeatingLoveMessage(
  recentHistory: readonly string[],
  pool: readonly string[] = LITTLE_LOVE_MESSAGES,
  randomFn: () => number = Math.random
): { message: string; nextHistory: string[] } {
  if (pool.length === 0) {
    return { message: 'Thinking of you right now', nextHistory: [] };
  }
  if (pool.length === 1) {
    return { message: pool[0], nextHistory: [pool[0]] };
  }

  const windowLimit = Math.max(1, Math.min(pool.length - 1, Math.floor(pool.length * 0.45)));
  const blockedWindow = new Set(recentHistory.slice(-windowLimit));
  let candidates = pool.filter((msg) => !blockedWindow.has(msg));

  if (candidates.length === 0) {
    const lastMessage = recentHistory[recentHistory.length - 1];
    candidates = pool.filter((msg) => msg !== lastMessage);
  }
  if (candidates.length === 0) {
    candidates = [...pool];
  }

  const rawIdx = Math.floor(Math.max(0, Math.min(0.999999, randomFn())) * candidates.length);
  const picked = candidates[rawIdx] || pool[0];
  const nextHistory = [...recentHistory.filter((m) => m !== picked), picked].slice(-windowLimit);

  return { message: picked, nextHistory };
}
