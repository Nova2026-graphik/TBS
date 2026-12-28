import { contenuDuSite } from '../utils/contenuSite'

export default defineEventHandler(async () => (await contenuDuSite('fr')).branches)
