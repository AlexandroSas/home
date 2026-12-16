import {Container} from './Container.js'

export class Link {
    constructor(id, placeholder, url, img, args = {}){
        this.id = `link_${this.id}`
        this.placeholder = placeholder
        this.url = url
        this.img = img
        this.args = args
    }

    r(cnt){
        const dom = new Container(this.id, {classname: "flex items-center p-2 gap-2 bg-white rounded-md cursor-pointer"}).r()
        
        const cnt_img = new Container(`img_${this.id}`, {classname: "rounded-full p-2"}).r(dom)
        const img = document.createElement('img')
        img.alt = this.img
        img.src = this.img
        img.className = "size-[2em] bg-white"
        cnt_img.appendChild(img)

        const placeholder = document.createElement('p')
        const link = document.createElement('a')
        link.href = this.url
        link.target = "_blank"
        link.textContent = this.placeholder
        placeholder.appendChild(link)
        dom.appendChild(placeholder)
        
        cnt?.appendChild(dom)
        return dom
    }
}