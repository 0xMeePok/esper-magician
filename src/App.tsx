import PicturesPage from './PicturesPage.tsx'
import BoardsPage from './components/boards/BoardsPage.tsx'
import GuessPage from './components/guess/GuessPage.tsx'
import NearPage from './components/near/NearPage.tsx'
import ShotsPage from './components/shots/ShotsPage.tsx'
import TextPage from './components/text/TextPage.tsx'
import { usePage } from './route.ts'

export default function App() {
  const page = usePage()
  // A page of its own each: what is picked on one doesn't carry over to the other.
  if (page === 'screens') return <PicturesPage key="screens" page="screens" />
  if (page === 'text') return <TextPage />
  if (page === 'shots') return <ShotsPage />
  if (page === 'forehead') return <GuessPage />
  if (page === 'boards') return <BoardsPage />
  if (page === 'proximity') return <NearPage />
  return <PicturesPage key="pictures" />
}
