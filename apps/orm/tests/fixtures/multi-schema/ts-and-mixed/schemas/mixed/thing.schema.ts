import { f, model } from '../../../../../../src/schema';

export const MsTmThing = model('MsTmThing', {
  id: f.record().id(),
  title: f.string(),
});
