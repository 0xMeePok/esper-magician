import PicturesPage from './PicturesPage.tsx'
import BoardsPage from './components/boards/BoardsPage.tsx'
import GuessPage from './components/guess/GuessPage.tsx'
import NearPage from './components/near/NearPage.tsx'
import ShotsPage from './components/shots/ShotsPage.tsx'
import TextPage from './components/text/TextPage.tsx'
import { usePage } from './route.ts'

export default function App() {
  const page = usePage()
  if (page === 'text') return <TextPage />
  if (page === 'shots') return <ShotsPage />
  if (page === 'forehead') return <GuessPage />
  if (page === 'boards') return <BoardsPage />
  if (page === 'proximity') return <NearPage />
  return <PicturesPage page={page} />
}
