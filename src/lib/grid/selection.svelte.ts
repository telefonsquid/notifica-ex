import { SvelteSet } from 'svelte/reactivity';

/*
    Picked notes on the page. A plain click toggles one, a shift click takes the whole stretch
    from the last one clicked, in whatever order the grid shows them.
*/
export class Selection {
    #ids = new SvelteSet<string>()
    #anchor: string | null = null      // the last note clicked, where a shift click range starts

    has(id: string): boolean {
        return this.#ids.has(id)
    }

    clear(){
        this.#ids.clear()
        this.#anchor = null
    }

    toggle(id: string){
        if(this.#ids.has(id)) this.#ids.delete(id)
        else this.#ids.add(id)
        this.#anchor = id
    }

    // A stack goes in or out as a whole, partly picked counts as out
    toggleGroup(ids: string[]){
        const pick = !ids.every((id) => this.#ids.has(id))
        for(const id of ids){
            if(pick) this.#ids.add(id)
            else this.#ids.delete(id)
        }
        this.#anchor = ids.at(-1) ?? this.#anchor
    }

    add(ids: string[]){
        for(const id of ids) this.#ids.add(id)
    }

    // The stretch from the anchor to these notes follows them: picked when they weren't, dropped when they were | a folded stack clicked counts with all its notes
    toggleRange(ids: string[], order: string[]){

        const from = this.#anchor && this.#ids.size ? order.indexOf(this.#anchor) : -1
        const spots = ids.map((id) => order.indexOf(id)).filter((spot) => spot >= 0)
        if(from < 0 || !spots.length) return this.toggleGroup(ids)

        const pick = !ids.every((id) => this.#ids.has(id))
        for(const other of order.slice(Math.min(from, ...spots), Math.max(from, ...spots) + 1)){
            if(pick) this.#ids.add(other)
            else this.#ids.delete(other)
        }
        this.#anchor = ids.at(-1) ?? this.#anchor
    }
}
