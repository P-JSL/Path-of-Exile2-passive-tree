/** PoB2 Item XML is mixed content: raw text plus ModRange elements.
 * Keep all existing attributes and child metadata when editing raw item text.
 * @param {Element} item Item element from a PoB2 XML document
 * @returns {string} Raw item text, excluding child element content
 */
export function getItemRaw(item){
  return Array.from(item.childNodes).filter(node=>node.nodeType===3||node.nodeType===4).map(node=>node.nodeValue||'').join('');
}
/**
 * Replace only the direct raw text, leaving the original child elements intact.
 * @param {Element} item Item element
 * @param {string} raw Edited item text
 */
export function setItemRaw(item,raw){
  const nodes=Array.from(item.childNodes).filter(node=>node.nodeType===3||node.nodeType===4);
  if(getItemRaw(item)===raw)return;
  for(const node of nodes)item.removeChild(node);
  item.insertBefore(item.ownerDocument.createTextNode(raw),item.firstChild);
}
