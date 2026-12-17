// Objetos sobre a mesa (vista de cima), modelados e renderizados em 3D (tools/props) para parecer foto real.
// A luz vem do alto à esquerda: as sombras já vêm na imagem, caindo para baixo/direita.

// Objetos renderizados em 3D (tools/props): largura real de cada imagem, em cm
const PROP_CM = { pen: 16.50, phone: 10.87, notebook: 18.3, laptop: 34.83 };
const propImg = (n, cls) => `<img class="prop ${cls}" src="/props/${n}.webp" alt="" draggable="false" style="width:calc(var(--cm, 20px) * ${PROP_CM[n]})">`;

// mesa vista de cima (modo Read)
function deskFlatHTML() {
  return `<div class="desk" aria-hidden="true">
    ${propImg('laptop', 'laptop')}${propImg('notebook', 'notebook')}${propImg('phone', 'phone')}
    ${propImg('pen', 'pen')}
  </div>`;
}

// mesma mesa na cena da entrada (no plano inclinado da mesa)
function deskSceneHTML() {
  return propImg('laptop', 's-laptop') + propImg('pen', 's-pen') + propImg('notebook', 's-notebook') + propImg('phone', 's-phone');
}
