import {
	createBar,
	deleteProject,
	getProject,
	listBars,
	rotateSecretKey,
	setAllowedOrigins,
	setRestrictEstimates,
} from "@crowdbar/db";
import { error, fail, redirect } from "@sveltejs/kit";
import { api } from "#lib/server/api.js";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals, params }) => {
	const ownerId = (locals.user as { id: string }).id;
	const project = await getProject(locals.db, ownerId, params.id);
	// 404 rather than 403, so another developer cannot even confirm the project exists.
	if (!project) error(404, "Project not found");
	return { project, bars: await listBars(locals.db, ownerId, project.id) };
};

export const actions: Actions = {
	deleteProject: async ({ locals, params, request }) => {
		const confirmName = String(
			(await request.formData()).get("confirmName") ?? "",
		);
		const ownerId = (locals.user as { id: string }).id;
		const project = await getProject(locals.db, ownerId, params.id);
		if (!project) error(404, "Project not found");
		if (confirmName !== project.name)
			return fail(400, {
				action: "deleteProject",
				error: "Type the project name exactly to delete it",
			});
		// Histograms first: if that fails the project still exists, so deleting again retries.
		for (const bar of await listBars(locals.db, ownerId, project.id))
			await api()?.deleteBar(bar.id);
		await deleteProject(locals.db, ownerId, project.id);
		redirect(303, "/projects");
	},
	// The key is returned once, in this response only; only its hash is kept.
	secretKey: async ({ locals, params }) => {
		const ownerId = (locals.user as { id: string }).id;
		const secretKey = await rotateSecretKey(locals.db, ownerId, params.id);
		if (!secretKey) error(404, "Project not found");
		return { action: "secretKey", secretKey };
	},
	restrict: async ({ locals, params, request }) => {
		const restrict = (await request.formData()).get("restrict") === "on";
		const ownerId = (locals.user as { id: string }).id;
		if (!(await getProject(locals.db, ownerId, params.id)))
			error(404, "Project not found");
		try {
			await setRestrictEstimates(locals.db, ownerId, params.id, restrict);
		} catch (e) {
			if (e instanceof RangeError)
				return fail(400, { action: "restrict", error: e.message });
			throw e;
		}
		return { action: "restrict", saved: true };
	},
	origins: async ({ locals, params, request }) => {
		const origins = String((await request.formData()).get("origins") ?? "");
		const ownerId = (locals.user as { id: string }).id;
		if (!(await getProject(locals.db, ownerId, params.id)))
			error(404, "Project not found");
		try {
			await setAllowedOrigins(
				locals.db,
				ownerId,
				params.id,
				origins.split("\n"),
			);
		} catch (e) {
			if (e instanceof RangeError)
				return fail(400, { action: "origins", origins, error: e.message });
			throw e;
		}
		return { action: "origins", saved: true };
	},
	createBar: async ({ locals, params, request }) => {
		const form = await request.formData();
		const name = String(form.get("name") ?? "");
		const slug = String(form.get("slug") ?? "");
		const ownerId = (locals.user as { id: string }).id;
		if (!(await getProject(locals.db, ownerId, params.id)))
			error(404, "Project not found");
		try {
			await createBar(locals.db, ownerId, params.id, { name, slug });
		} catch (e) {
			if (e instanceof RangeError)
				return fail(400, { name, slug, error: e.message });
			throw e;
		}
		redirect(303, `/projects/${params.id}/bars/${slug}`);
	},
};
