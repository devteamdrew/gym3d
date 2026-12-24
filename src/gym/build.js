// The equipment of a plan, built and loaded by the warehouse's instancer (src/scene/warehouse/equipment.js): one template
// per distinct piece, drawn once for all its copies. Shared by the page and by the checks.
import { createEquipment } from '../scene/warehouse/equipment.js';

export function buildEquipment( plan ) {

	const eq = createEquipment( { slots: plan.slots, finish: plan.finish } );
	// wall pieces hang at their mounting height, ceiling pieces under the ceiling, unless the slot says y
	for ( const k of eq.kinds ) {

		const mount = k.root.userData.mount;
		if ( ! mount ) continue;
		k.slots.forEach( ( s, i ) => {

			if ( ! s.autoY ) return;
			s.y = mount.kind === 'ceiling' ? plan.room.height - k.rest.max.y : mount.height_m;
			k.place( i );

		} );

	}

	return eq;

}
