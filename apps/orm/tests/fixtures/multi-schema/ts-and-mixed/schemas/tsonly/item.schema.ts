import { f, model } from '../../../../../../src/schema';

export const MsTmItem = model('MsTmItem', {
  id: f.record().id(),
  label: f.string(),
  count: f.int().default(0),
});
