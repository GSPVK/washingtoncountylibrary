export interface CarQuizQuestionDefinition {
  id: string;
  answer: string;
  imagePath: string;
  options: [string, string, string, string];
  signatureTraits: string;
  differencesByGuess: Record<string, string>;
}

export interface ShuffledCarQuizQuestion {
  id: string;
  answer: string;
  imagePath: string;
  options: string[];
  signatureTraits: string;
  differencesByGuess: Record<string, string>;
}

export interface QuizOptionFeedback {
  isCorrect: boolean;
  correctAnswer: string;
  selectedAnswer: string;
  title: string;
  explanation: string;
}

export interface QuizResultSummary {
  score: number;
  total: number;
  heading: string;
  message: string;
}

export const CAR_QUIZ_QUESTIONS: CarQuizQuestionDefinition[] = [
  {
    id: 'car-2106',
    answer: '2106',
    imagePath: 'assets/cars/2106.jpg',
    options: ['2106', '2103', '2110', '2105'],
    signatureTraits:
      'Notice the quad round headlights seated inside black plastic rectangular bezels, plastic corner bumper caps, wider taillights with built-in reverse lamps, and the single lower side trim strip.',
    differencesByGuess: {
      '2103':
        'The 2103 also has four round headlights, but it uses a bright all-chrome grille with chrome headlight surrounds (no black plastic bezels), narrower taillights with a separate reverse lamp, and a higher double chrome waist strip.',
      '2110':
        'The 2110 is a mid-1990s rounded front-wheel-drive sedan with flush rectangular headlights and body-colored bumpers — completely different from the boxy, chrome-accented 1970s Lada 2106.',
      '2105':
        'The 2105 has two large single rectangular headlights, a flat black slatted grille, and flush aluminum bumpers, whereas the 2106 wears four round headlights in black bezels.',
    },
  },
  {
    id: 'car-2108',
    answer: '2108',
    imagePath: 'assets/cars/2108.jpg',
    options: ['2108', '2109', '21099', '2113'],
    signatureTraits:
      'This is the 3-door Sputnik/Samara hatchback: long front doors, angular wedge rear hatch, flat rectangular headlights, and boxy black plastic bumpers.',
    differencesByGuess: {
      '2109':
        'The 2109 shares the same front end and body style, but it is a 5-door hatchback with shorter front doors and separate rear passenger doors.',
      '21099':
        'The 21099 uses the same Samara nose, but it is a 4-door notchback sedan with a protruding trunk lid instead of a sloping 3-door hatchback tail.',
      '2113':
        'The 2113 is the later Samara-2 facelift (2004+), recognizable by smoother rounded body-colored bumpers, curved narrower headlights, and rounded side cladding instead of the 2108’s sharp black plastic trim.',
    },
  },
  {
    id: 'car-2107',
    answer: '2107',
    imagePath: 'assets/cars/2107.jpg',
    options: ['2107', '2105', '2104', '2106'],
    signatureTraits:
      'The flagship tall chrome radiator grille projecting slightly forward ("Zhiguli Mercedes"), raised center hood bulge, single rectangular headlights, and thick chrome-topped plastic bumpers give the 2107 away.',
    differencesByGuess: {
      '2105':
        'The 2105 shares the same boxy body and rectangular headlights, but it has a flat black slatted grille sitting flush with the hood and simpler flat aluminum bumpers without the tall chrome frame.',
      '2104':
        'The 2104 is the 5-door station wagon (estate) based on the 2105 front end — flat black grille and an extended cargo roofline — not the chrome-grilled 4-door 2107 sedan.',
      '2106':
        'The 2106 wears four round headlights inside black rectangular bezels and rounded chrome-accented corner bumpers, whereas the 2107 has two rectangular headlights and the tall chrome grille.',
    },
  },
  {
    id: 'car-2103',
    answer: '2103',
    imagePath: 'assets/cars/2103.jpg',
    options: ['2103', '2106', '2102', '2112'],
    signatureTraits:
      'Four round headlights framed directly by a bright all-chrome slatted grille (no black plastic bezels), slim chrome bumpers with vertical rubber overriders, and classic double side trim mark the 2103.',
    differencesByGuess: {
      '2106':
        'Very close twin! The 2106 frames its four round headlights inside black plastic rectangular bezels, uses plastic-capped bumper corners, and switches to larger taillights with integrated reverse lights.',
      '2102':
        'The 2102 is a 5-door station wagon built on the original 2101 front end, so it has only two single round headlights and a long boxy wagon rear instead of a chrome-trimmed quad-light sedan body.',
      '2112':
        'The 2112 is a late-1990s aerodynamic 5-door hatchback with smooth rounded headlights and body-colored bumpers — generations newer than the boxy 1970s chrome-heavy 2103 sedan.',
    },
  },
  {
    id: 'car-2101',
    answer: '2101',
    imagePath: 'assets/cars/2101.jpg',
    options: ['2101', '2102', '2103', '2104'],
    signatureTraits:
      'The original "Kopeyka" sedan features two single round headlights, small round amber turn signals below them, a flat fine-slat chrome grille, and slim chrome bumpers (often with vertical "fang" overriders).',
    differencesByGuess: {
      '2102':
        'The 2102 has the exact same front end as the 2101, but it is a 5-door station wagon (estate) with an extended boxy roofline and vertical tailgate rather than a sedan trunk.',
      '2103':
        'The 2103 is the upscale sibling with four round headlights (two pairs) and a much taller chrome grille, whereas the 2101 has only two single round headlights.',
      '2104':
        'The 2104 is a 1980s square-bodied station wagon with rectangular headlights, a flat black grille, and a boxy cargo rear — far removed from the rounded chrome-heavy 2101 sedan.',
    },
  },
];

export function shuffleItems<T>(items: readonly T[], rng: () => number = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function createShuffledQuiz(
  rng: () => number = Math.random
): ShuffledCarQuizQuestion[] {
  return shuffleItems(CAR_QUIZ_QUESTIONS, rng).map((q) => ({
    id: q.id,
    answer: q.answer,
    imagePath: q.imagePath,
    options: shuffleItems(q.options, rng),
    signatureTraits: q.signatureTraits,
    differencesByGuess: { ...q.differencesByGuess },
  }));
}

export function getOptionFeedback(
  question: Pick<
    CarQuizQuestionDefinition,
    'answer' | 'signatureTraits' | 'differencesByGuess'
  >,
  selectedAnswer: string
): QuizOptionFeedback {
  const isCorrect = selectedAnswer === question.answer;
  if (isCorrect) {
    return {
      isCorrect: true,
      correctAnswer: question.answer,
      selectedAnswer,
      title: `Correct! That is the Lada ${question.answer}.`,
      explanation: question.signatureTraits,
    };
  }

  const diff =
    question.differencesByGuess[selectedAnswer] ??
    `The photographed car is a Lada ${question.answer}. ${question.signatureTraits}`;

  return {
    isCorrect: false,
    correctAnswer: question.answer,
    selectedAnswer,
    title: `Not quite — that is a Lada ${question.answer} (you picked ${selectedAnswer}).`,
    explanation: diff,
  };
}

export function calculateQuizScore(
  questions: ReadonlyArray<{ id: string; answer: string }>,
  answers: Readonly<Record<string, string>>
): number {
  let score = 0;
  for (const q of questions) {
    if (answers[q.id] === q.answer) {
      score += 1;
    }
  }
  return score;
}

export function getQuizResultSummary(score: number, total: number): QuizResultSummary {
  const teaser = 'Score 5/5 to unlock Oak Street bonus slips';
  const promo = "Promo Code: IDDQD — unlocks a second opinion when you're stuck";

  if (score <= 0) {
    return {
      score,
      total,
      heading: 'Back to the Manuals!',
      message: `Tough start! Looks like these classic imports all blend together — stop by the Reference Desk to browse our automotive repair manuals and give it another shot.\n\n${teaser}`,
    };
  }
  if (score === 1) {
    return {
      score,
      total,
      heading: 'First Gear',
      message: `One down! You spotted a familiar grille, but a quick refresher on square vs. round headlights will take you a lot further.\n\n${teaser}`,
    };
  }
  if (score === 2) {
    return {
      score,
      total,
      heading: 'Cruising Along',
      message: `Not bad for a casual glance! You know your way around the parking lot, though a couple of trim twins still slipped past you.\n\n${teaser}`,
    };
  }
  if (score === 3) {
    return {
      score,
      total,
      heading: 'Solid Spotter',
      message: `Solid result! Better than half the library staff — you can definitely tell a classic sedan apart from a hatchback.\n\n${teaser}`,
    };
  }
  if (score === 4) {
    return {
      score,
      total,
      heading: 'Sharp Eye!',
      message: `Impressive eye! Just one tiny badge or bumper detail kept you from a clean sweep. The folks at Oak Street Auto Market would be proud.\n\n${teaser}`,
    };
  }
  return {
    score,
    total,
    heading: 'Certified Classic Expert!',
    message: `Perfect 5/5! Certified classic Lada expert! Even the 2103 vs. 2106 trap couldn't fool you. Claim your eternal bragging rights.\n\n${promo}`,
  };
}
