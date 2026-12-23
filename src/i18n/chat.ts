// What people say: kept apart from the other texts because these are lists to draw from.
import { getLang } from './index';

const LINES = {
  nl: [
    'Hoi! Lekker weertje, hè? Het regent maar een beetje.',
    'Gezellig dat je even stopt!',
    'Ik zoek mijn fiets. Hij is zwart. Net als alle andere.',
    'Weet jij waarom hagelslag zo lekker is? Ik ook niet.',
    'Doe mij een stroopwafel en ik ben je beste vriend.',
    'Ik heb net drie bruggen geteld. Of was het vier?',
    'Pas op voor de eenden, die hebben haast!',
    'Mijn kat denkt dat hij de baas van Overvecht is.',
    'Tegenwind! Heen én terug! Hoe kan dat nou?',
    'Ik ga patat halen. Met een berg mayonaise.',
    'Mooie schoenen heb je. Kun je er hard op rennen?',
    'Ik oefen op mijn klompendans. Niet kijken!',
  ],
  en: [
    'Hi! Lovely weather, eh? It only rains a little.',
    'How nice of you to stop!',
    'I am looking for my bike. It is black. Like all the others.',
    'Do you know why chocolate sprinkles on bread are so good? Me neither.',
    'Give me a stroopwafel and I am your best friend.',
    'I just counted three bridges. Or was it four?',
    'Watch out for the ducks, they are in a hurry!',
    'My cat thinks he is the boss of Overvecht.',
    'Head wind! There AND back! How is that possible?',
    'I am off to get chips. With a mountain of mayonnaise.',
    'Nice shoes. Can you run fast in them?',
    'I am practising my clog dance. Don’t look!',
  ],
};

const JOKES = {
  nl: [
    'Wat is geel en kan niet zwemmen? Een graafmachine!',
    'Waarom nam de koe de trein niet? Ze had al een boe-s.',
    'Hoe noem je een boemerang die niet terugkomt? Een stok.',
    'Wat zegt de ene muur tegen de andere? Ik zie je op de hoek!',
    'Waarom gaat een banaan naar de dokter? Hij voelt zich krom.',
    'Wat is groen en zit in een hoekje? Een stoute komkommer.',
    'Twee eieren koken. Zegt de een: wat is het heet! Zegt de ander: help, een pratend ei!',
    'Wat doet een Hollander met een lekke band? Lopen en klagen!',
    'Waarom kunnen vissen niet tennissen? Ze zijn bang voor het net.',
    'Wat is het favoriete vak van een slang? Ssssommen.',
    'Hoe vraagt een kaas of je op de foto wilt? Zeg eens… mens!',
    'Waarom is de fiets zo moe? Omdat hij twee-wielig is geweest.',
  ],
  en: [
    'What is yellow and cannot swim? A digger!',
    'Why did the cow cross the road? To get to the udder side.',
    'What do you call a boomerang that does not come back? A stick.',
    'What did one wall say to the other? Meet you at the corner!',
    'Why did the banana see the doctor? It was not peeling well.',
    'What has ears but cannot hear? A cornfield.',
    'Two eggs are boiling. One says: it’s hot! The other: help, a talking egg!',
    'Why can’t a bicycle stand up by itself? It is two tyred.',
    'Why are fish bad at tennis? They are scared of the net.',
    'What is a snake’s favourite subject? Hisssstory.',
    'What do cheeses say for a photo? Say… people!',
    'Why was the maths book sad? It had too many problems.',
  ],
};

const RIDDLES = {
  nl: [
    { q: 'Wat heeft tanden maar kan niet bijten?', a: ['Een kam', 'Een hond', 'Een boterham'] },
    { q: 'Wat wordt natter als je ermee afdroogt?', a: ['Een handdoek', 'Een paraplu', 'Een eend'] },
    { q: 'Wat heeft twee wielen en staat vaak in de gracht?', a: ['Een fiets', 'Een vliegtuig', 'Een koe'] },
    { q: 'Wat heeft een nek maar geen hoofd?', a: ['Een fles', 'Een giraf', 'Een lepel'] },
    { q: 'Hoe meer je eruit haalt, hoe groter het wordt. Wat is het?', a: ['Een kuil', 'Een taart', 'Een koekjestrommel'] },
    { q: 'Wat heeft wijzers maar wijst niemand aan op straat?', a: ['Een klok', 'Een agent', 'Een wegwijzer'] },
  ],
  en: [
    { q: 'What has teeth but cannot bite?', a: ['A comb', 'A dog', 'A sandwich'] },
    { q: 'What gets wetter the more it dries?', a: ['A towel', 'An umbrella', 'A duck'] },
    { q: 'What has two wheels and often ends up in a Dutch canal?', a: ['A bicycle', 'A plane', 'A cow'] },
    { q: 'What has a neck but no head?', a: ['A bottle', 'A giraffe', 'A spoon'] },
    { q: 'The more you take from it, the bigger it gets. What is it?', a: ['A hole', 'A cake', 'A biscuit tin'] },
    { q: 'What has hands but cannot clap?', a: ['A clock', 'A baby', 'A crab'] },
  ],
};

/** Draws from a shuffled bag, so nothing comes back until the rest has had a turn. */
export function bag(n: number) {
  let left: number[] = [], last = -1;
  return () => {
    if (!left.length) {
      left = Array.from({ length: n }, (_, i) => i).sort(() => Math.random() - 0.5);
      if (left[left.length - 1] === last && n > 1) left.unshift(left.pop()!);
    }
    return (last = left.pop()!);
  };
}

const nextLine = bag(LINES.nl.length), nextJoke = bag(JOKES.nl.length), nextRiddle = bag(RIDDLES.nl.length);
export const line = () => LINES[getLang()][nextLine()];
export const joke = () => JOKES[getLang()][nextJoke()];
/** The right answer is the first one. */
export const riddle = () => RIDDLES[getLang()][nextRiddle()];
export const CHAT = { LINES, JOKES, RIDDLES };
