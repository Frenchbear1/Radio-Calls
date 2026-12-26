import { Button } from '../kit'
export default function Missing({ what = 'This page' }: { what?: string }) {
  return <div className="wait"><h1>{what} isn’t here yet</h1><p>The rest of Radio Calls works as usual.</p><Button href="#/">Go home</Button></div>
}
