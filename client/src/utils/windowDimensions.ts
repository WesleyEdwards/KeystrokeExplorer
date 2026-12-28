import { RefObject, useEffect, useState } from "react"

/** The element's current offset size, kept up to date as it resizes. */
export const useContainerDimensions = (ref: RefObject<HTMLElement | null>) => {
    const [size, setSize] = useState({ width: 0, height: 0 })

    useEffect(() => {
        const element = ref.current
        if (!element) return
        const measure = () => setSize({ width: element.offsetWidth, height: element.offsetHeight })
        measure()
        const observer = new ResizeObserver(measure)
        observer.observe(element)
        return () => observer.disconnect()
    }, [ref])

    return size
}
