import { BrowserRouter, Routes, Route } from "react-router-dom";
import Data from './components/Data'
import SimpleData from './components/SimpleData'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/simple" element={<SimpleData />} />
        <Route path="/" element={<Data />} />
      </Routes>
    </BrowserRouter>
  )
}
