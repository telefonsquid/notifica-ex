// New labels and views are named like the next free number, i.e. "Label 4"
export function freeName(noun: string, named: { name: string }[]): string {
    const taken = new Set(named.map(({ name }) => name.toLowerCase()))
    let number = named.length + 1
    while(taken.has(`${noun} ${number}`.toLowerCase())) number++
    return `${noun} ${number}`
}
