#!/usr/bin/env node
import { launch } from '../../vx/tools/native/exact3-launch.mjs'

launch(import.meta.dirname, process.argv.slice(2))
