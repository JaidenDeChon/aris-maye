import { describe, expect, it } from 'bun:test';
import mongoose from 'mongoose';
import { linkMaterials } from './link-materials';

const ownerId = new mongoose.Types.ObjectId();
const vialId = new mongoose.Types.ObjectId();
const OURS = new Map([
    ['Vial', vialId],
    ['Vial of blood', ownerId],
]);

const material = (name: string, quantity = 1, consumed = true) => ({ item: { name }, quantity, consumed });
const link = (...materials: ReturnType<typeof material>[]) =>
    linkMaterials(materials, ownerId, async (name) => ({
        itemId: OURS.get(name) ?? null,
        ignored: name === 'String jewellery',
    }));

describe('linkMaterials', () => {
    it('links the ones we have', async () => {
        expect(await link(material('Vial'))).toEqual({
            ingredients: [{ consumedDuringCreation: true, amount: 1, item: vialId }],
            missingIngredients: [],
            consumesOwner: false,
        });
    });

    it("keeps the name and amount of one we don't have, without its page section", async () => {
        const { ingredients, missingIngredients } = await link(material('Vial'), material('Blood sac#Full', 50));
        expect(ingredients).toHaveLength(1);
        expect(missingIngredients).toEqual([{ name: 'Blood sac', amount: 50 }]);
    });

    it("doesn't call one missing when it isn't used up, or isn't an item", async () => {
        const { missingIngredients } = await link(material('New needle', 1, false), material('String jewellery'));
        expect(missingIngredients).toEqual([]);
    });

    it('says when the recipe takes the item itself', async () => {
        expect(await link(material('Vial of blood'))).toEqual({
            ingredients: [],
            missingIngredients: [],
            consumesOwner: true,
        });
    });
});
