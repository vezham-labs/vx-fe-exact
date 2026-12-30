import { useState } from 'react'

import { Button } from '@vezham/react-v3'

import { increment } from '@vx/crm'

import './index.css'

const Home = () => {
  const [value, setValue] = useState(0)

  return (
    <main className="product-counter">
      <h1>Vezham CRM</h1>
      <output>Count: {value}</output>
      <Button onPress={() => setValue(increment)}>Add one</Button>
    </main>
  )
}

export default Home
