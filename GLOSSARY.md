# Lanemate

Lanemate warns developers when two open pull requests in one Bitbucket repository are likely to get in each other's way.

## Language

**Tracked pull request**:
An open pull request that Lanemate knows about, because it saw the pull request being opened or updated. A pull request stops being tracked when it is merged or declined.
_Avoid_: Active work, active pull request, record (that is the stored form)

**Ticket key**:
The key of a Jira ticket, such as `SHOP-12`, found in a pull request's title or branch name.
_Avoid_: Issue key, ticket id

**Overlap**:
The relation between two **tracked pull requests** of one repository that change at least one common file or carry at least one common **ticket key**. An overlap always has exactly two pull requests.
_Avoid_: Conflict (a merge conflict is something else), collision, clash

**Warning**:
The comment Lanemate posts on a pull request to tell its author about an **overlap**. Each pull request of an overlap gets one warning for that overlap.
_Avoid_: Heads-up, alert, notification

**Lanemate page**:
The page in a Bitbucket repository, under Apps → Lanemate, that shows the repository's **tracked pull requests** and the **overlaps** among them.
_Avoid_: Dashboard, panel, overview
