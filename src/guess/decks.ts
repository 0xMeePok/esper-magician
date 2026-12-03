import type { GuessDeck } from './guessCore.ts'

/** The decks that come with the game. Everyone's own decks join these on the Forehead page. */
export const BUILT_IN_DECKS: readonly (GuessDeck & { id: string })[] = [
  {
    id: 'animals',
    name: 'Animals',
    words: [
      'Elephant', 'Giraffe', 'Penguin', 'Kangaroo', 'Octopus', 'Crocodile', 'Flamingo', 'Hedgehog', 'Peacock', 'Dolphin',
      'Zebra', 'Panda', 'Koala', 'Sloth', 'Cheetah', 'Ostrich', 'Jellyfish', 'Lobster', 'Camel', 'Rhino', 'Hippo',
      'Gorilla', 'Parrot', 'Owl', 'Bat', 'Squirrel', 'Beaver', 'Raccoon', 'Skunk', 'Porcupine', 'Walrus', 'Seal',
      'Shark', 'Whale', 'Turtle', 'Frog', 'Snail', 'Butterfly', 'Spider', 'Bumblebee', 'Llama', 'Moose', 'Wolf',
      'Chameleon',
    ],
  },
  {
    id: 'food',
    name: 'Food & Drink',
    words: [
      'Pizza', 'Sushi', 'Spaghetti', 'Pancakes', 'Popcorn', 'Tacos', 'Burrito', 'Hot dog', 'Cheeseburger', 'French fries',
      'Ice cream', 'Chocolate', 'Donut', 'Croissant', 'Bagel', 'Pretzel', 'Ramen', 'Dumplings', 'Curry', 'Lasagna',
      'Omelette', 'Waffles', 'Cupcake', 'Brownie', 'Cheesecake', 'Watermelon', 'Pineapple', 'Banana split', 'Coconut',
      'Avocado', 'Lemonade', 'Milkshake', 'Smoothie', 'Bubble tea', 'Coffee', 'Hot chocolate', 'Orange juice', 'Nachos',
      'Fried rice', 'Corn on the cob', 'Candy floss', 'Marshmallow',
    ],
  },
  {
    id: 'actions',
    name: 'Actions',
    words: [
      'Swimming', 'Juggling', 'Surfing', 'Skiing', 'Bowling', 'Dancing', 'Sneezing', 'Yawning', 'Brushing teeth',
      'Tying shoelaces', 'Climbing a ladder', 'Playing guitar', 'Driving a car', 'Riding a bike', 'Flying a kite',
      'Walking a dog', 'Taking a selfie', 'Doing push-ups', 'Jumping rope', 'Rowing a boat', 'Fishing', 'Knitting',
      'Painting a wall', 'Baking a cake', 'Chopping wood', 'Playing drums', 'Milking a cow', 'Blowing bubbles',
      'Ice skating', 'Boxing', 'Yoga', 'Skateboarding', 'Cheerleading', 'Sleepwalking', 'Mowing the lawn',
      'Washing dishes', 'Ironing a shirt', 'Popping a balloon', 'Shooting hoops', 'Hula hoop', 'Arm wrestling',
      'Changing a tyre',
    ],
  },
]
