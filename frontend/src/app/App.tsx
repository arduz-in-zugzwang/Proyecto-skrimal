import { AppRoutes } from '../routes'
import { Providers } from './providers'
import { GlobalEffects } from './GlobalEffects'
import { DecorativeCursor } from './DecorativeCursor'

export function App() { return <Providers><GlobalEffects /><DecorativeCursor /><AppRoutes /></Providers> }
