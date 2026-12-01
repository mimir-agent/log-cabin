export type Invitee = {
	kind: 'person' | 'team';
	id: string;
	name: string;
	src?: string | null;
	/** Teams only: the emoji they were given, and how many people are in them. */
	emoji?: string | null;
	count?: number;
};
