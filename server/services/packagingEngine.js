/**
 * Engine Logístico do Personaliza Flow
 * Calcula a quantidade de volumes/caixas reais com base no cadastro do produto + regra de embalagem.
 *
 * Regras de dimensão:
 *  - Volume com 1 unidade (envio unitário): utiliza EXCLUSIVAMENTE as dimensões e peso do Produto Unitário
 *    (sem somar tara da Caixa Master). Só cai no fallback da caixa se as dimensões unitárias não estiverem preenchidas.
 *  - Volume com 2+ unidades na mesma remessa (envio unificado): utiliza as dimensões e tara da Caixa Master
 *    respeitando max_qty_per_box.
 */

function calculatePackages(cartItemsWithRules) {
  const packages = [];
  let volumeCounter = 1;

  for (const item of cartItemsWithRules) {
    const { product = {}, rule = {}, quantity } = item;

    const unitWeight = parseFloat(product.unit_weight) || 0;
    const unitHeight = parseFloat(product.unit_height) || 0;
    const unitWidth = parseFloat(product.unit_width) || 0;
    const unitLength = parseFloat(product.unit_length) || 0;
    const hasUnitDimensions = unitHeight > 0 && unitWidth > 0 && unitLength > 0;

    const maxPerBox = Math.max(1, parseInt(rule.max_qty_per_box, 10) || 1);
    const boxTareWeight = parseFloat(rule.box_weight) || 0;
    const boxHeight = parseFloat(rule.box_height) || 10;
    const boxWidth = parseFloat(rule.box_width) || 10;
    const boxLength = parseFloat(rule.box_length) || 10;

    let remainingQty = Math.max(1, parseInt(quantity, 10) || 1);

    while (remainingQty > 0) {
      const currentBoxQty = Math.min(remainingQty, maxPerBox);
      const isSingleUnitVolume = currentBoxQty === 1;

      // Para volume unitário (1 un.), usa dimensões e peso unitários (sem tara da caixa master)
      const useUnitPackaging = isSingleUnitVolume && hasUnitDimensions;
      const effHeight = useUnitPackaging ? unitHeight : boxHeight;
      const effWidth = useUnitPackaging ? unitWidth : boxWidth;
      const effLength = useUnitPackaging ? unitLength : boxLength;

      let totalBoxWeight;
      if (isSingleUnitVolume && unitWeight > 0) {
        totalBoxWeight = parseFloat(unitWeight.toFixed(3));
      } else {
        totalBoxWeight = parseFloat((boxTareWeight + (currentBoxQty * unitWeight)).toFixed(3));
      }

      packages.push({
        volume_number: volumeCounter++,
        product_id: product.id,
        product_code: product.code,
        product_name: product.name,
        items_count: currentBoxQty,
        packaging_type: useUnitPackaging ? 'unitario' : 'caixa_master',
        weight: totalBoxWeight,
        height: effHeight,
        width: effWidth,
        length: effLength,
        cubic_volume: parseFloat(((effHeight * effWidth * effLength) / 1000000).toFixed(6)) // m³
      });

      remainingQty -= currentBoxQty;
    }
  }

  const totalWeight = parseFloat(packages.reduce((acc, p) => acc + p.weight, 0).toFixed(3));

  return {
    packages,
    total_volumes: packages.length,
    total_weight: totalWeight
  };
}

module.exports = {
  calculatePackages
};
