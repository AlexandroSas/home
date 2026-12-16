export class Container {
    constructor(id, args = {}){
        this.id = `cnt_${id}`
        this.args = args
    }

    r(cnt){
        const dom = document.createElement('div')
        dom.id = this.id
        dom.className = this.args.classname

        cnt?.appendChild(dom)
        return dom
    }
}