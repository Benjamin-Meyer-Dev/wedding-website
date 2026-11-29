import{c as s,r as i,j as e}from"./index-Ciqdfkfa.js";import{C as c}from"./clock-CTF5TtsY.js";import{C as d}from"./car-BHBzaTCc.js";import{M as h}from"./martini-DggUHzjb.js";/**
 * @license lucide-react v1.17.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const u=[["path",{d:"M10 16c.5.3 1.2.5 2 .5s1.5-.2 2-.5",key:"1u7htd"}],["path",{d:"M15 12h.01",key:"1k8ypt"}],["path",{d:"M19.38 6.813A9 9 0 0 1 20.8 10.2a2 2 0 0 1 0 3.6 9 9 0 0 1-17.6 0 2 2 0 0 1 0-3.6A9 9 0 0 1 12 3c2 0 3.5 1.1 3.5 2.5s-.9 2.5-2 2.5c-.8 0-1.5-.4-1.5-1",key:"11xh7x"}],["path",{d:"M9 12h.01",key:"157uk2"}]],p=s("baby",u);/**
 * @license lucide-react v1.17.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const k=[["path",{d:"M2 20v-8a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v8",key:"1k78r4"}],["path",{d:"M4 10V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4",key:"fb3tl2"}],["path",{d:"M12 4v6",key:"1dcgq2"}],["path",{d:"M2 18h20",key:"ajqnye"}]],y=s("bed-double",k);/**
 * @license lucide-react v1.17.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const f=[["path",{d:"M8 6v6",key:"18i7km"}],["path",{d:"M15 6v6",key:"1sg6z9"}],["path",{d:"M2 12h19.6",key:"de5uta"}],["path",{d:"M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2 0-.4-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.1 6 18 6H4a2 2 0 0 0-2 2v10h3",key:"1wwztk"}],["circle",{cx:"7",cy:"18",r:"2",key:"19iecd"}],["path",{d:"M9 18h5",key:"lrx6i"}],["circle",{cx:"16",cy:"18",r:"2",key:"1v4tcr"}]],m=s("bus",f);/**
 * @license lucide-react v1.17.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const b=[["path",{d:"M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z",key:"1wgbhj"}]],v=s("shirt",b);/**
 * @license lucide-react v1.17.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const x=[["path",{d:"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2",key:"1yyitq"}],["circle",{cx:"9",cy:"7",r:"4",key:"nufk8"}],["line",{x1:"19",x2:"19",y1:"8",y2:"14",key:"1bvyxn"}],["line",{x1:"22",x2:"16",y1:"11",y2:"11",key:"1shjgl"}]],g=s("user-plus",x),q=[{icon:"time",q:"When should I arrive?",a:"Be seated by 1:30 PM. The ceremony begins at 2:00 PM sharp."},{icon:"wear",q:"What is the dress code?",a:"We’d love for you to dress in church-friendly cocktail attire. Our wonderful wedding party will be dressed in blue on our special day!"},{icon:"parking",q:"Is there parking, or should we arrange a ride/shuttle?",a:"There is parking at both the church and Rebel Creek. Feel free to leave your car at Rebel Creek overnight and hop on our shuttle to the Delta Hotel Waterloo. See the Travel page for details."},{icon:"shuttle",q:"How do we get back to the hotel?",a:"Our shuttle runs from Rebel Creek to the Delta Hotel Waterloo at the end of the night. Leave your car at the club overnight and pick it up in the morning."},{icon:"hotel",q:"Is there a hotel block?",a:"Yes! We have a hotel block at the Delta Hotel Waterloo. See the Travel page for the link and booking info."},{icon:"kids",q:"Are kids invited?",a:"As much as we love your little ones, we’ve decided to keep our wedding an adults-only celebration. Thanks for understanding!"},{icon:"plusOne",q:"Can I bring a plus-one?",a:"To help us keep things intimate, we’re only able to accommodate the guests named on your invitation. Thank you for understanding!"},{icon:"bar",q:"Will there be an open bar?",a:"Yes! Cocktails, wine, and a full bar until last call at 11:30 PM."}],j={wear:v,bar:h,kids:p,parking:d,time:c,hotel:y,plusOne:g,shuttle:m};function w({name:n}){const r=j[n];return r?e.jsx(r,{"aria-hidden":"true"}):null}function H(){const[n,r]=i.useState(null),l=t=>r(a=>a===t?null:t);return e.jsx("section",{className:"scene faq",children:e.jsxs("div",{className:"faq-inner",children:[e.jsx("header",{className:"page-head faq-head",children:e.jsx("h1",{className:"page-title rev",style:{"--rd":"70ms"},children:"Flip for Answers"})}),e.jsx("ul",{className:"faq-grid",children:q.map((t,a)=>e.jsx("li",{className:"faq-cell rev-fade",style:{"--rd":`${200+a*50}ms`},children:e.jsx("div",{className:`faq-card${n===a?" is-flipped":""}`,role:"button",tabIndex:0,"aria-pressed":n===a,"aria-label":`${n===a?"Hide answer":"Reveal answer"} for ${t.q}`,onClick:()=>l(a),onKeyDown:o=>{(o.key==="Enter"||o.key===" ")&&(o.preventDefault(),l(a))},children:e.jsxs("div",{className:"faq-card-inner",children:[e.jsxs("div",{className:"faq-face faq-front",children:[e.jsx("span",{className:"faq-num","aria-hidden":"true",children:e.jsx(w,{name:t.icon})}),e.jsx("span",{className:"faq-q",children:t.q})]}),e.jsx("div",{className:"faq-face faq-back",children:e.jsx("span",{className:"faq-a",children:t.a})})]})})},a))})]})})}export{H as default};
