import { fetchSuggestedCreators } from "../utils/feed"

/**
 * Suggested accounts. The old implementation selected the first five rows in
 * physical table order and called it random; this ranks by recent engagement
 * and excludes people you have blocked or already are.
 */
const useGetRandomUsers = async () => {
    try {
        const creators = await fetchSuggestedCreators()

        return creators.map((creator) => ({
            id: creator.user_id,
            name: creator.name,
            image: creator.image,
            handle: creator.handle,
        }))
    } catch (error) {
        console.error(error)
        return []
    }
}

export default useGetRandomUsers
