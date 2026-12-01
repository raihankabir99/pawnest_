import type { Article } from '../types';
import { applyCmsToArticles } from '../lib/cmsStore';

/**
 * The care journal. Every article links back into the catalogue: the birds it
 * is written for and the pieces that support the advice.
 */
export const articles: Article[] = [
  {
    id: 'african-grey-beginners',
    slug: 'african-grey-for-beginners',
    title: { en: 'An African Grey for Beginners' },
    excerpt: {
      en: 'What to know before an African Grey enters your home: noise, time, space and the long years ahead.',
    },
    category: { en: 'Beginner guide' },
    readMinutes: 7,
    publishedAt: '2026-09-02',
    hero: '/images/bird-grey.jpg',
    sections: [
      {
        heading: { en: 'First, the lifespan' },
        body: {
          en: 'An African Grey lives 50 to 60 years, which makes it a companion for a whole generation rather than a phase. Before buying, ask who will care for it in twenty years, and answer honestly. In the showroom we ask every new keeper to write a fallback care plan before handover.',
        },
      },
      {
        heading: { en: 'Noise in a real home' },
        body: {
          en: 'An African Grey is not a silent bird, but it is not the loudest either. Expect calling at dawn and dusk, which settles once a routine exists. If the home has a newborn, or you work from home on continuous calls, plan a quiet spot away from the bedroom.',
        },
      },
      {
        heading: { en: 'Daily time' },
        body: {
          en: 'One to two hours out of the cage with direct interaction is the realistic minimum. African Greys are highly intelligent, and boredom turns into feather plucking or screaming. Split the time into two short sessions rather than one long one — consistency matters more than duration.',
        },
      },
      {
        heading: { en: 'Mistakes we see often' },
        body: {
          en: 'Buying a cage smaller than the bird needs, feeding seed only, and covering the cage all day to keep it quiet. Those three produce a bird that looks calm and is actually unwell. A suitable habitat starts at 90 cm wide, and nutrition starts with cold-pressed pellets plus fresh vegetables.',
        },
      },
    ],
    takeaways: [
      { en: 'Commit to at least twenty years, not one.' },
      { en: 'A 90 cm cage is the minimum, not the ideal.' },
      { en: 'Two short daily sessions beat one long one.' },
    ],
    relatedBirdIds: ['african-grey-congo'],
    relatedProductIds: ['ahsa-domed-salon-cage', 'cold-pressed-grey-pellets', 'olive-wood-foraging-ladder'],
  },
  {
    id: 'african-grey-nutrition',
    slug: 'feeding-the-african-grey',
    title: { en: 'Feeding the African Grey' },
    excerpt: {
      en: 'The pellet, vegetable and nut ratio, how often to serve it, and the calcium mistakes common in Greys.',
    },
    category: { en: 'Nutrition' },
    readMinutes: 6,
    publishedAt: '2026-08-19',
    hero: '/images/nutrition-bowls.jpg',
    sections: [
      {
        heading: { en: 'The base: 60% pellets' },
        body: {
          en: 'Cold-pressed pellets are the backbone because they stop the bird from picking only what it likes. Choose Grey-specific pellets in the right size and serve them in the morning when appetite is highest. Do not keep the bowl full all day — measured portions protect weight.',
        },
      },
      {
        heading: { en: 'Vegetables: 25%' },
        body: {
          en: 'Dark greens, carrot, pepper and squash are served fresh and removed after two hours. Avoid avocado, onion, garlic and chocolate entirely. If the bird refuses vegetables, chop them small and mix them into the pellets gradually over two weeks.',
        },
      },
      {
        heading: { en: 'Calcium and vitamin A' },
        body: {
          en: 'Calcium deficiency in Greys shows first as a weak beak and mild tremors. Supplements are not added at random: they follow a diet review or veterinary advice. The goal is a balanced system, not a shelf of supplements.',
        },
      },
      {
        heading: { en: 'Nuts as a reward' },
        body: {
          en: 'Nuts are not a staple, they are a training tool. Two or three a day is enough, used for teaching cues or encouraging a return to the cage. Overfeeding them is the leading cause of fatty liver in captive birds.',
        },
      },
    ],
    takeaways: [
      { en: '60% pellets, 25% vegetables, 15% fruit and nuts.' },
      { en: 'Remove fresh vegetables after two hours.' },
      { en: 'Nuts are a training reward, not a meal.' },
    ],
    relatedBirdIds: ['african-grey-congo', 'blue-fronted-amazon'],
    relatedProductIds: ['cold-pressed-grey-pellets', 'oasis-nut-fruit-blend', 'golden-feathers-omega'],
  },
  {
    id: 'early-illness-signs',
    slug: 'early-signs-of-illness',
    title: { en: 'Early Signs of Illness' },
    excerpt: {
      en: 'Birds hide illness until it is advanced. These signs deserve a vet visit the same week.',
    },
    category: { en: 'Health' },
    readMinutes: 5,
    publishedAt: '2026-08-04',
    hero: '/images/care-kit.jpg',
    sections: [
      {
        heading: { en: 'Why birds hide illness' },
        body: {
          en: 'In the wild a weak bird is the first target, so birds evolved to look normal until the very end. That means even a small behavioural change deserves attention, because you are seeing the last 10% of an illness rather than its beginning.',
        },
      },
      {
        heading: { en: 'Five signs not to ignore' },
        body: {
          en: 'Fluffed feathers with a bird sitting low on the perch, changed droppings colour, open-mouth or audible breathing, weight loss, and a sudden drop in activity or appetite. Any two together mean a vet appointment within 48 hours, not a wait-and-see.',
        },
      },
      {
        heading: { en: 'A weekly scale' },
        body: {
          en: 'The cheapest diagnostic tool in your home is a precise kitchen scale. Weigh the bird weekly at the same time and record it. A 5% loss without an obvious reason is a stronger signal than any visual impression.',
        },
      },
      {
        heading: { en: 'What not to do' },
        body: {
          en: 'Do not give antibiotics without a vet, do not overheat the bird suddenly, and do not wait for it to improve tomorrow. Calling the showroom or an avian vet on day one is far cheaper than a late treatment.',
        },
      },
    ],
    takeaways: [
      { en: 'A sick bird looks normal until the illness is advanced.' },
      { en: 'A recorded weekly weight reveals what the eye misses.' },
      { en: 'Two signs together = a vet within 48 hours.' },
    ],
    relatedBirdIds: ['african-grey-congo', 'eclectus-parrot', 'grey-cockatiel'],
    relatedProductIds: ['grooming-beak-care-kit', 'oasis-mist-bath-station'],
  },
  {
    id: 'sizing-a-habitat',
    slug: 'sizing-a-habitat-correctly',
    title: { en: 'Sizing a Habitat Correctly' },
    excerpt: {
      en: 'The rule is not “the biggest you can afford” but the widest horizontal flight space that suits the bird and your room.',
    },
    category: { en: 'Habitat' },
    readMinutes: 6,
    publishedAt: '2026-07-22',
    hero: '/images/habitat-aviary.jpg',
    sections: [
      {
        heading: { en: 'Width before height' },
        body: {
          en: 'Birds fly horizontally; they do not climb like squirrels. A narrow, tall cage looks elegant in a salon but prevents the bird from opening its wings. Start with width: 60 cm for small birds, 80–90 for medium, and 120+ for large.',
        },
      },
      {
        heading: { en: 'Bar spacing' },
        body: {
          en: 'Spacing matters more than bar thickness: 1.2 cm for cockatiels and Senegals, 1.8–2 cm for Greys and Amazons, 2.5 cm for macaws. Wide spacing with a small bird means a trapped head — one of the most common accidents we see.',
        },
      },
      {
        heading: { en: 'Placement in the home' },
        body: {
          en: 'Place the cage in a corner so the bird has a wall behind it and at least one side, away from the kitchen (PTFE fumes) and direct air-conditioning flow. Avoid the centre of the room and a window that bakes all day.',
        },
      },
      {
        heading: { en: 'Furniture that works' },
        body: {
          en: 'A good habitat reads as furniture, not a metal cage: solid wood, bird-safe finish and a removable tray. In Al Ahsa we see many beautiful cages that cannot be cleaned — beauty without cleanability becomes a health problem within a month.',
        },
      },
    ],
    takeaways: [
      { en: 'Measure width first, then height.' },
      { en: 'Bar spacing is the safety number.' },
      { en: 'A cage you cannot clean is not a good cage.' },
    ],
    relatedBirdIds: ['african-grey-congo', 'umbrella-cockatoo', 'sun-conure'],
    relatedProductIds: ['ahsa-domed-salon-cage', 'majlis-flight-aviary', 'riyadh-atrium-tower'],
  },
  {
    id: 'indoor-flight-enrichment',
    slug: 'indoor-flight-and-enrichment',
    title: { en: 'Indoor Flight and Enrichment' },
    excerpt: {
      en: 'How to make a room safe for free flight, and which toys are actually worth buying.',
    },
    category: { en: 'Behaviour' },
    readMinutes: 5,
    publishedAt: '2026-07-09',
    hero: '/images/toys-wood.jpg',
    sections: [
      {
        heading: { en: 'Securing the room in ten minutes' },
        body: {
          en: 'Cover mirrors, close windows, turn off fans and move cables. Check the plants: many houseplants are toxic to birds. Block gaps behind furniture, because a curious bird will go where you cannot reach.',
        },
      },
      {
        heading: { en: 'Flight is not a luxury' },
        body: {
          en: 'Flight builds muscle, maintains weight and reduces neurotic behaviour. Ten minutes of free flight daily beats an hour inside a large cage. If the bird is clipped, consult a specialist before any further clipping decision.',
        },
      },
      {
        heading: { en: 'Toys should be destroyed' },
        body: {
          en: 'A good toy is finished within two weeks because the bird spent time dismantling it. Untreated safe wood, cotton rope and foraging boxes. Avoid shiny plastic, thin metal rings and artificial dyes.',
        },
      },
    ],
    takeaways: [
      { en: 'Ten minutes of free flight a day changes behaviour.' },
      { en: 'A toy that cannot be destroyed is not a toy.' },
      { en: 'Secure the room before the first outing.' },
    ],
    relatedBirdIds: ['sun-conure', 'senegal-parrot', 'blue-and-gold-macaw'],
    relatedProductIds: ['olive-wood-foraging-ladder', 'acacia-foraging-wheel', 'palm-rope-swing'],
  },
  {
    id: 'first-week-at-home',
    slug: 'the-first-week-at-home',
    title: { en: 'The First Week at Home' },
    excerpt: {
      en: 'A seven-day plan to lower stress: from the travel crate to the first step outside the cage.',
    },
    category: { en: 'Transition' },
    readMinutes: 6,
    publishedAt: '2026-06-28',
    hero: '/images/salon-interior.jpg',
    sections: [
      {
        heading: { en: 'Day one: quiet only' },
        body: {
          en: 'Place the cage in its final position before the bird arrives. Do not open the door, do not film, do not invite relatives. The bird needs 24 hours to hear the house and confirm it is safe. Water and pellets in clear view, and part of the cage covered with a light cloth.',
        },
      },
      {
        heading: { en: 'Days 2–4: introduction' },
        body: {
          en: 'Sit beside the cage for ten minutes several times a day and talk quietly. Offer treats from outside the bars. Do not grab or force it out. The goal is not interaction but teaching the bird that your presence is not a threat.',
        },
      },
      {
        heading: { en: 'Days 5–7: first outing' },
        body: {
          en: 'Open the door and leave the decision to the bird. Some come out in a minute, others need a week. Feed only inside the cage at this stage so it returns willingly. A successful first outing is one that ends with a calm return.',
        },
      },
      {
        heading: { en: 'When to call us' },
        body: {
          en: 'If the bird refuses food for more than 24 hours, sits fluffed at the cage floor, or passes abnormal droppings — call the same day. We follow every bird we hand over with two calls in its first month, and those calls are not a courtesy.',
        },
      },
    ],
    takeaways: [
      { en: 'Day one is for quiet, not photographs.' },
      { en: 'Never force the bird out.' },
      { en: 'No food for 24 hours = call immediately.' },
    ],
    relatedBirdIds: ['african-grey-congo', 'umbrella-cockatoo', 'grey-cockatiel'],
    relatedProductIds: ['ahsa-domed-salon-cage', 'cold-pressed-grey-pellets', 'grooming-beak-care-kit'],
  },
];

applyCmsToArticles(articles);

export const articleById = (id: string) => articles.find((article) => article.id === id || article.slug === id);

export const journalCategories = Array.from(new Set(articles.map((article) => article.category.en)));
