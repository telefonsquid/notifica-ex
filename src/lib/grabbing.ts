/*
    While something is dragged the whole page shows the grabbing cursor and selects no text.
    The mark sits on the root element: a body:has() rule made the browser restyle every card whenever any node came or went.
*/

export const holdGrab = () => { document.documentElement.dataset.grabbing = '' }
export const releaseGrab = () => { delete document.documentElement.dataset.grabbing }
