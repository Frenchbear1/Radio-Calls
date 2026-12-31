import { expect, it } from 'vitest'
import { shorterBroadcasts } from '../broadcast'

it('drops the part of a field name nobody recorded, never the weather', () => {
  const wx = '1753 Zulu, wind 240 at 8.'
  expect(shorterBroadcasts(`Prescott Regional/Ernest A Love Field information C, ${wx}`)).toEqual([`Prescott Regional Airport information C, ${wx}`, `information C, ${wx}`])
  expect(shorterBroadcasts(`Sedona Airport automated weather observation, ${wx}`)).toEqual([`automated weather observation, ${wx}`])
  expect(shorterBroadcasts('Naples Tower, runway 5')).toEqual([])
})
