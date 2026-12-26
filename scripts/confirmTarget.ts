const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]']

/**
 * Call before the first write. These scripts use the service role key, which
 * skips every access rule, and .env usually points at the live project -- so
 * the person running one has to name the project it will change.
 */
export const confirmTarget = (supabaseUrl: string, argv: string[]): void => {
    const { hostname } = new URL(supabaseUrl)
    if (LOCAL_HOSTS.includes(hostname)) return

    const project = hostname.split('.')[0]
    const named = argv.find((arg) => arg.startsWith('--project='))?.slice('--project='.length)
    if (named === project) return

    throw new Error(
        `This would change data in the Supabase project "${project}" (${hostname}).\n` +
        (named === undefined ? '' : `You named "${named}", which is a different one.\n`) +
        `If that is the one you mean, add --project=${project}`
    )
}
