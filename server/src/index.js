import { loadConfig } from './config.js'
import { createApp } from './app.js'

const config = loadConfig(process.env)
const app = createApp({ config })

app.listen(config.port, () => {
  console.log(`SnapSell server listening on port ${config.port}`)
})
