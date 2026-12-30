"""Operations of the Mailora API 1.4.0. Generated: do not edit."""

from typing import Any, Dict, List, Literal, Optional, Union

from ._transport import UNSET, Group, Transport, Unset

# ruff: noqa: E501


class Credentials(Group):
    """`mailora.credentials`"""

    def get(
        self,
    ) -> Dict[str, Any]:
        """Check an API key or token.

        What the API key or OAuth token used for this call can do. Needs no permission, handy to
        test a key.
        """
        answer: Dict[str, Any] = self._client.request(
            "GET",
            "/credentials",
        )
        return answer


class Accounts(Group):
    """`mailora.accounts`"""

    def list(
        self,
    ) -> Dict[str, Any]:
        """List mailboxes.

        Mailboxes the caller may access: the primary @mailora.me address and Mailora Plus custom-
        domain mailboxes. Team shared mailboxes granted to the caller (`shared: true`, with the
        granted `role`) are included only when the API key or OAuth consent lists them explicitly;
        "all mailboxes" covers owned mailboxes only.
        """
        answer: Dict[str, Any] = self._client.request(
            "GET",
            "/accounts",
        )
        return answer


class Folders(Group):
    """`mailora.folders`"""

    def list(
        self,
        *,
        account_id: str,
    ) -> Dict[str, Any]:
        """List folders.

        IMAP folders of a mailbox with message and unread counters.

        Args:
            account_id: Mailbox id (see listMailboxes).
        """
        answer: Dict[str, Any] = self._client.request(
            "GET",
            "/accounts/{accountId}/folders",
            path_params={"accountId": account_id},
        )
        return answer

    def create(
        self,
        *,
        account_id: str,
        path: str,
    ) -> Dict[str, Any]:
        """Create a folder.

        Args:
            account_id: Mailbox id (see listMailboxes).
            path: Full path of the new folder, using the server delimiter for sub-folders.
        """
        answer: Dict[str, Any] = self._client.request(
            "POST",
            "/accounts/{accountId}/folders",
            path_params={"accountId": account_id},
            body={"path": path},
        )
        return answer


class Messages(Group):
    """`mailora.messages`"""

    def list(
        self,
        *,
        account_id: str,
        folder: Union[str, Unset] = UNSET,
        unread: Union[Union[Literal["true", "false"], bool], Unset] = UNSET,
        page: Union[int, Unset] = UNSET,
        limit: Union[int, Unset] = UNSET,
    ) -> Dict[str, Any]:
        """List messages in a folder.

        Newest first (pinned messages on top). Paginate with `page` while `hasMore` is true.

        Args:
            folder: Folder path (see listFolders). Defaults to INBOX.
            unread: Only unread messages.
        """
        answer: Dict[str, Any] = self._client.request(
            "GET",
            "/accounts/{accountId}/messages",
            path_params={"accountId": account_id},
            query={"folder": folder, "unread": unread, "page": page, "limit": limit},
        )
        return answer

    def search(
        self,
        *,
        q: str,
        account_id: Union[str, Unset] = UNSET,
        folder: Union[str, Unset] = UNSET,
        page: Union[int, Unset] = UNSET,
        limit: Union[int, Unset] = UNSET,
    ) -> Dict[str, Any]:
        """Search messages.

        Full-text search on subject and addresses. Supports operators in `q`: from:, to:, subject:,
        is:unread, is:read, is:flagged, has:attachment, before:YYYY-MM-DD, since:YYYY-MM-DD. Without
        `accountId`, searches every accessible mailbox.
        """
        answer: Dict[str, Any] = self._client.request(
            "GET",
            "/messages/search",
            query={"q": q, "accountId": account_id, "folder": folder, "page": page, "limit": limit},
        )
        return answer

    def get(
        self,
        *,
        message_id: str,
        format: Union[Literal["text", "html"], Unset] = UNSET,
        max_chars: Union[int, Unset] = UNSET,
    ) -> Dict[str, Any]:
        """Get a message.

        Full message with plain-text body. Reading does not mark the message as read.
        """
        answer: Dict[str, Any] = self._client.request(
            "GET",
            "/messages/{messageId}",
            path_params={"messageId": message_id},
            query={"format": format, "maxChars": max_chars},
        )
        return answer

    def thread(
        self,
        *,
        message_id: str,
    ) -> Dict[str, Any]:
        """Get the conversation of a message.

        Every message of the conversation, oldest first, across folders of the same mailbox.
        """
        answer: Dict[str, Any] = self._client.request(
            "GET",
            "/messages/{messageId}/thread",
            path_params={"messageId": message_id},
        )
        return answer

    def batch(
        self,
        *,
        ids: List[str],
        action: Literal["markRead", "markUnread", "flag", "unflag", "archive", "trash", "junk", "move"],
        destination: Union[str, Unset] = UNSET,
    ) -> Dict[str, Any]:
        """Apply an action to messages.

        Mark read/unread, flag/unflag, archive, move to trash or junk, or move to a folder
        (`destination`). Up to 100 ids. Moving changes message ids: list the destination folder to
        get the new ones.

        Args:
            destination: Folder path, required for action=move.
        """
        answer: Dict[str, Any] = self._client.request(
            "POST",
            "/messages/batch",
            body={"ids": ids, "action": action, "destination": destination},
        )
        return answer

    def set_tags(
        self,
        *,
        message_id: str,
        tags: List[str],
    ) -> Dict[str, Any]:
        """Set the tags of a message.

        Replaces the tags (labels) of the message. Tag names must already exist (see list_tags).
        """
        answer: Dict[str, Any] = self._client.request(
            "PUT",
            "/messages/{messageId}/tags",
            path_params={"messageId": message_id},
            body={"tags": tags},
        )
        return answer

    def send(
        self,
        *,
        account_id: str,
        to: List[str],
        subject: str,
        text: str,
        cc: Union[List[str], Unset] = UNSET,
        bcc: Union[List[str], Unset] = UNSET,
        reply_to: Union[str, Unset] = UNSET,
        html: Union[str, Unset] = UNSET,
        attachments: Union[List[Dict[str, Any]], Unset] = UNSET,
        from_: Union[str, Unset] = UNSET,
        in_reply_to: Union[str, Unset] = UNSET,
        draft_id: Union[str, Unset] = UNSET,
        idempotency_key: Union[str, Unset] = UNSET,
    ) -> Dict[str, Any]:
        """Send an email.

        Sends immediately (or saves a draft in draft-first mode). Honors `Idempotency-Key`:
        replaying the same key never sends twice. Subject to the daily sending quota of the plan.

        Args:
            text: Plain-text body.
            html: Optional HTML body; the plain-text body stays the fallback.
            from_: Sender address: the mailbox address or one of its managed aliases.
            in_reply_to: RFC 5322 Message-ID of the message being replied to (exposed by
                `get_message`). The server completes the References chain: the reply threads into
                the conversation. For a plain reply prefer `reply_to_message`, which also quotes the
                original.
            draft_id: Draft replaced by this email.
            idempotency_key: Same key, same answer for 24 hours: a repeated call never acts twice.
        """
        answer: Dict[str, Any] = self._client.request(
            "POST",
            "/accounts/{accountId}/send",
            path_params={"accountId": account_id},
            body={"to": to, "cc": cc, "bcc": bcc, "replyTo": reply_to, "subject": subject, "text": text, "html": html, "attachments": attachments, "from": from_, "inReplyTo": in_reply_to, "draftId": draft_id},
            idempotency_key=idempotency_key,
        )
        return answer

    def reply(
        self,
        *,
        message_id: str,
        text: str,
        html: Union[str, Unset] = UNSET,
        reply_all: Union[bool, Unset] = UNSET,
        attachments: Union[List[Dict[str, Any]], Unset] = UNSET,
        idempotency_key: Union[str, Unset] = UNSET,
    ) -> Dict[str, Any]:
        """Reply to a message.

        Replies in the same conversation (Re: subject, threading headers, quoted original).

        Args:
            idempotency_key: Same key, same answer for 24 hours: a repeated call never acts twice.
        """
        answer: Dict[str, Any] = self._client.request(
            "POST",
            "/messages/{messageId}/reply",
            path_params={"messageId": message_id},
            body={"text": text, "html": html, "replyAll": reply_all, "attachments": attachments},
            idempotency_key=idempotency_key,
        )
        return answer

    def forward(
        self,
        *,
        message_id: str,
        to: List[str],
        cc: Union[List[str], Unset] = UNSET,
        text: Union[str, Unset] = UNSET,
        idempotency_key: Union[str, Unset] = UNSET,
    ) -> Dict[str, Any]:
        """Forward a message.

        Forwards the message body (quoted) to new recipients. Original attachments are not forwarded
        in v1.

        Args:
            idempotency_key: Same key, same answer for 24 hours: a repeated call never acts twice.
        """
        answer: Dict[str, Any] = self._client.request(
            "POST",
            "/messages/{messageId}/forward",
            path_params={"messageId": message_id},
            body={"to": to, "cc": cc, "text": text},
            idempotency_key=idempotency_key,
        )
        return answer

    def schedule(
        self,
        *,
        account_id: str,
        to: List[str],
        subject: str,
        text: str,
        send_at: str,
        cc: Union[List[str], Unset] = UNSET,
        bcc: Union[List[str], Unset] = UNSET,
        reply_to: Union[str, Unset] = UNSET,
        html: Union[str, Unset] = UNSET,
        attachments: Union[List[Dict[str, Any]], Unset] = UNSET,
        from_: Union[str, Unset] = UNSET,
        in_reply_to: Union[str, Unset] = UNSET,
        idempotency_key: Union[str, Unset] = UNSET,
    ) -> Dict[str, Any]:
        """Schedule an email.

        Sends later at `sendAt` (cancellable from Mailora). In draft-first mode, saves a draft
        instead.

        Args:
            text: Plain-text body.
            html: Optional HTML body; the plain-text body stays the fallback.
            from_: Sender address: the mailbox address or one of its managed aliases.
            in_reply_to: RFC 5322 Message-ID of the message being replied to (exposed by
                `get_message`). The server completes the References chain: the reply threads into
                the conversation. For a plain reply prefer `reply_to_message`, which also quotes the
                original.
            send_at: ISO 8601 date-time with offset, in the future (e.g. 2026-11-03T09:00:00+01:00).
            idempotency_key: Same key, same answer for 24 hours: a repeated call never acts twice.
        """
        answer: Dict[str, Any] = self._client.request(
            "POST",
            "/accounts/{accountId}/scheduled",
            path_params={"accountId": account_id},
            body={"to": to, "cc": cc, "bcc": bcc, "replyTo": reply_to, "subject": subject, "text": text, "html": html, "attachments": attachments, "from": from_, "inReplyTo": in_reply_to, "sendAt": send_at},
            idempotency_key=idempotency_key,
        )
        return answer


class Attachments(Group):
    """`mailora.attachments`"""

    def download(
        self,
        *,
        message_id: str,
        part: str,
    ) -> bytes:
        """Download an attachment.

        Decoded content of one attachment, streamed as a file download. `part` comes from the
        `attachments` of `GET /messages/{messageId}`.

        Args:
            part: MIME part number, e.g. "2" or "1.2".
        """
        answer: bytes = self._client.request(
            "GET",
            "/messages/{messageId}/attachments/{part}",
            path_params={"messageId": message_id, "part": part},
            binary=True,
        )
        return answer


class Tags(Group):
    """`mailora.tags`"""

    def list(
        self,
    ) -> Dict[str, Any]:
        """List tags.

        Tags (labels) defined by the user, shared by all their mailboxes.
        """
        answer: Dict[str, Any] = self._client.request(
            "GET",
            "/tags",
        )
        return answer

    def create(
        self,
        *,
        name: str,
        color: Union[str, Unset] = UNSET,
    ) -> Dict[str, Any]:
        """Create a tag.

        Fails with 409 when a tag with the same name exists (case-insensitive).
        """
        answer: Dict[str, Any] = self._client.request(
            "POST",
            "/tags",
            body={"name": name, "color": color},
        )
        return answer


class Drafts(Group):
    """`mailora.drafts`"""

    def create(
        self,
        *,
        account_id: str,
        to: Union[List[str], Unset] = UNSET,
        cc: Union[List[str], Unset] = UNSET,
        bcc: Union[List[str], Unset] = UNSET,
        subject: Union[str, Unset] = UNSET,
        text: Union[str, Unset] = UNSET,
        html: Union[str, Unset] = UNSET,
        attachments: Union[List[Dict[str, Any]], Unset] = UNSET,
        in_reply_to: Union[str, Unset] = UNSET,
    ) -> Dict[str, Any]:
        """Create a draft.

        Saves a draft in the Drafts folder; the user can review and send it from Mailora.

        Args:
            in_reply_to: RFC 5322 Message-ID of the message replied to: the draft stays attached to
                the conversation.
        """
        answer: Dict[str, Any] = self._client.request(
            "POST",
            "/accounts/{accountId}/drafts",
            path_params={"accountId": account_id},
            body={"to": to, "cc": cc, "bcc": bcc, "subject": subject, "text": text, "html": html, "attachments": attachments, "inReplyTo": in_reply_to},
        )
        return answer

    def update(
        self,
        *,
        message_id: str,
        to: Union[List[str], Unset] = UNSET,
        cc: Union[List[str], Unset] = UNSET,
        bcc: Union[List[str], Unset] = UNSET,
        subject: Union[str, Unset] = UNSET,
        text: Union[str, Unset] = UNSET,
        html: Union[str, Unset] = UNSET,
        attachments: Union[List[Dict[str, Any]], Unset] = UNSET,
        in_reply_to: Union[str, Unset] = UNSET,
    ) -> Dict[str, Any]:
        """Replace a draft.

        Replaces the draft content. The draft gets a new id: list the Drafts folder to retrieve it.

        Args:
            in_reply_to: RFC 5322 Message-ID of the message replied to: the draft stays attached to
                the conversation.
        """
        answer: Dict[str, Any] = self._client.request(
            "PUT",
            "/drafts/{messageId}",
            path_params={"messageId": message_id},
            body={"to": to, "cc": cc, "bcc": bcc, "subject": subject, "text": text, "html": html, "attachments": attachments, "inReplyTo": in_reply_to},
        )
        return answer

    def delete(
        self,
        *,
        message_id: str,
    ) -> Dict[str, Any]:
        """Delete a draft."""
        answer: Dict[str, Any] = self._client.request(
            "DELETE",
            "/drafts/{messageId}",
            path_params={"messageId": message_id},
        )
        return answer


class Scheduled(Group):
    """`mailora.scheduled`"""

    def list(
        self,
        *,
        account_id: Union[str, Unset] = UNSET,
    ) -> Dict[str, Any]:
        """List scheduled emails.

        Emails you scheduled that have not been sent yet, soonest first.

        Args:
            account_id: Only this mailbox.
        """
        answer: Dict[str, Any] = self._client.request(
            "GET",
            "/scheduled",
            query={"accountId": account_id},
        )
        return answer

    def cancel(
        self,
        *,
        scheduled_id: str,
    ) -> Dict[str, Any]:
        """Cancel a scheduled email.

        Deletes a pending scheduled email: it is not sent and its content is not kept.

        Args:
            scheduled_id: Scheduled email id (see list_scheduled_emails).
        """
        answer: Dict[str, Any] = self._client.request(
            "DELETE",
            "/scheduled/{scheduledId}",
            path_params={"scheduledId": scheduled_id},
        )
        return answer


class Contacts(Group):
    """`mailora.contacts`"""

    def list(
        self,
        *,
        q: Union[str, Unset] = UNSET,
        page: Union[int, Unset] = UNSET,
        limit: Union[int, Unset] = UNSET,
    ) -> Dict[str, Any]:
        """Search contacts.

        Address book sorted by name. `q` matches name, email addresses, phone numbers and company
        (case-insensitive substring). Paginate with `page` while `hasMore` is true.

        Args:
            q: Free-text filter.
        """
        answer: Dict[str, Any] = self._client.request(
            "GET",
            "/contacts",
            query={"q": q, "page": page, "limit": limit},
        )
        return answer

    def create(
        self,
        *,
        email: str,
        name: Union[str, Unset] = UNSET,
        phone: Union[str, Unset] = UNSET,
        company: Union[str, Unset] = UNSET,
        job_title: Union[str, Unset] = UNSET,
        notes: Union[str, Unset] = UNSET,
        birthday: Union[Optional[str], Unset] = UNSET,
        favorite: Union[bool, Unset] = UNSET,
    ) -> Dict[str, Any]:
        """Create a contact.

        Fails with 409 when a contact with the same primary email already exists.

        Args:
            email: Primary email address (unique in the address book).
            name: Display name. Defaults to the email address.
            birthday: YYYY-MM-DD or --MM-DD. Empty string or null clears it.
        """
        answer: Dict[str, Any] = self._client.request(
            "POST",
            "/contacts",
            body={"email": email, "name": name, "phone": phone, "company": company, "jobTitle": job_title, "notes": notes, "birthday": birthday, "favorite": favorite},
        )
        return answer

    def get(
        self,
        *,
        contact_id: str,
    ) -> Dict[str, Any]:
        """Get a contact.

        Args:
            contact_id: Contact id (see search_contacts).
        """
        answer: Dict[str, Any] = self._client.request(
            "GET",
            "/contacts/{contactId}",
            path_params={"contactId": contact_id},
        )
        return answer

    def update(
        self,
        *,
        contact_id: str,
        email: Union[str, Unset] = UNSET,
        name: Union[str, Unset] = UNSET,
        phone: Union[str, Unset] = UNSET,
        company: Union[str, Unset] = UNSET,
        job_title: Union[str, Unset] = UNSET,
        notes: Union[str, Unset] = UNSET,
        birthday: Union[Optional[str], Unset] = UNSET,
        favorite: Union[bool, Unset] = UNSET,
    ) -> Dict[str, Any]:
        """Update a contact.

        Partial update: only the provided fields change.

        Args:
            contact_id: Contact id (see search_contacts).
            birthday: YYYY-MM-DD or --MM-DD. Empty string or null clears it.
        """
        answer: Dict[str, Any] = self._client.request(
            "PATCH",
            "/contacts/{contactId}",
            path_params={"contactId": contact_id},
            body={"email": email, "name": name, "phone": phone, "company": company, "jobTitle": job_title, "notes": notes, "birthday": birthday, "favorite": favorite},
        )
        return answer

    def delete(
        self,
        *,
        contact_id: str,
    ) -> Dict[str, Any]:
        """Delete a contact.

        Also removes it from the synced address book and closes pending shares of this contact.

        Args:
            contact_id: Contact id (see search_contacts).
        """
        answer: Dict[str, Any] = self._client.request(
            "DELETE",
            "/contacts/{contactId}",
            path_params={"contactId": contact_id},
        )
        return answer


class Calendars(Group):
    """`mailora.calendars`"""

    def list(
        self,
    ) -> Dict[str, Any]:
        """List calendars.

        Own calendars (writable), domain calendars and calendars shared by other Mailora users
        (read-only).
        """
        answer: Dict[str, Any] = self._client.request(
            "GET",
            "/calendars",
        )
        return answer

    def free_slots(
        self,
        *,
        start: str,
        end: str,
        duration_minutes: int,
        workday_start: Union[str, Unset] = UNSET,
        workday_end: Union[str, Unset] = UNSET,
        time_zone: Union[str, Unset] = UNSET,
        include_weekends: Union[Union[Literal["true", "false"], bool], Unset] = UNSET,
    ) -> Dict[str, Any]:
        """Find free time slots.

        Free intervals of at least `durationMinutes` within working hours, computed from the events
        of your own calendars (all-day events count as busy). Intervals are maximal: pick any start
        inside one.

        Args:
            start: Range start, ISO 8601 date-time with offset.
            end: Range end, ISO 8601 date-time. At most 370 days after start.
            workday_start: Local start of the working day (HH:MM).
            workday_end: Local end of the working day (HH:MM).
            time_zone: IANA time zone of the working hours.
            include_weekends: Also search on Saturdays and Sundays.
        """
        answer: Dict[str, Any] = self._client.request(
            "GET",
            "/calendars/free-slots",
            query={"start": start, "end": end, "durationMinutes": duration_minutes, "workdayStart": workday_start, "workdayEnd": workday_end, "timeZone": time_zone, "includeWeekends": include_weekends},
        )
        return answer


class Events(Group):
    """`mailora.events`"""

    def list(
        self,
        *,
        start: str,
        end: str,
        calendar_id: Union[str, Unset] = UNSET,
    ) -> Dict[str, Any]:
        """List events.

        Events of every visible calendar overlapping the range (max 370 days), optionally filtered
        by calendar.

        Args:
            start: Range start, ISO 8601 date-time with offset.
            end: Range end, ISO 8601 date-time. At most 370 days after start.
            calendar_id: Only events of this calendar.
        """
        answer: Dict[str, Any] = self._client.request(
            "GET",
            "/calendars/events",
            query={"start": start, "end": end, "calendarId": calendar_id},
        )
        return answer

    def create(
        self,
        *,
        calendar_id: str,
        title: str,
        start: str,
        end: str,
        all_day: Union[bool, Unset] = UNSET,
        description: Union[str, Unset] = UNSET,
        location: Union[Optional[str], Unset] = UNSET,
        video_url: Union[Optional[str], Unset] = UNSET,
    ) -> Dict[str, Any]:
        """Create an event.

        Creates an event in one of your own calendars. No invitation email is sent.

        Args:
            calendar_id: Own calendar id (see list_calendars).
            start: ISO 8601 date-time with offset, or YYYY-MM-DD when allDay.
            end: ISO 8601 date-time with offset, or YYYY-MM-DD (inclusive last day) when allDay.
            location: Place or address; null clears it.
            video_url: Video meeting link (https); null clears it.
        """
        answer: Dict[str, Any] = self._client.request(
            "POST",
            "/calendars/{calendarId}/events",
            path_params={"calendarId": calendar_id},
            body={"title": title, "start": start, "end": end, "allDay": all_day, "description": description, "location": location, "videoUrl": video_url},
        )
        return answer

    def update(
        self,
        *,
        calendar_id: str,
        event_id: str,
        title: Union[str, Unset] = UNSET,
        start: Union[str, Unset] = UNSET,
        end: Union[str, Unset] = UNSET,
        all_day: Union[bool, Unset] = UNSET,
        description: Union[str, Unset] = UNSET,
        location: Union[Optional[str], Unset] = UNSET,
        video_url: Union[Optional[str], Unset] = UNSET,
    ) -> Dict[str, Any]:
        """Update an event.

        Partial update. Changing `allDay` requires both `start` and `end`. Attendees are kept but
        not notified.

        Args:
            calendar_id: Own calendar id (see list_calendars).
            event_id: Event id (see list_events).
            start: ISO 8601 date-time with offset, or YYYY-MM-DD when allDay.
            end: ISO 8601 date-time with offset, or YYYY-MM-DD (inclusive last day) when allDay.
            location: Place or address; null clears it.
            video_url: Video meeting link (https); null clears it.
        """
        answer: Dict[str, Any] = self._client.request(
            "PATCH",
            "/calendars/{calendarId}/events/{eventId}",
            path_params={"calendarId": calendar_id, "eventId": event_id},
            body={"title": title, "start": start, "end": end, "allDay": all_day, "description": description, "location": location, "videoUrl": video_url},
        )
        return answer

    def delete(
        self,
        *,
        calendar_id: str,
        event_id: str,
    ) -> Dict[str, Any]:
        """Delete an event.

        Deletes an event of one of your own calendars. Attendees are not notified.

        Args:
            calendar_id: Own calendar id (see list_calendars).
            event_id: Event id (see list_events).
        """
        answer: Dict[str, Any] = self._client.request(
            "DELETE",
            "/calendars/{calendarId}/events/{eventId}",
            path_params={"calendarId": calendar_id, "eventId": event_id},
        )
        return answer


class TaskLists(Group):
    """`mailora.task_lists`"""

    def list(
        self,
    ) -> Dict[str, Any]:
        """List task lists."""
        answer: Dict[str, Any] = self._client.request(
            "GET",
            "/task-lists",
        )
        return answer

    def create(
        self,
        *,
        name: str,
        color: Union[str, Unset] = UNSET,
    ) -> Dict[str, Any]:
        """Create a task list."""
        answer: Dict[str, Any] = self._client.request(
            "POST",
            "/task-lists",
            body={"name": name, "color": color},
        )
        return answer

    def update(
        self,
        *,
        list_id: str,
        name: Union[str, Unset] = UNSET,
        color: Union[str, Unset] = UNSET,
    ) -> Dict[str, Any]:
        """Rename or recolor a task list."""
        answer: Dict[str, Any] = self._client.request(
            "PATCH",
            "/task-lists/{listId}",
            path_params={"listId": list_id},
            body={"name": name, "color": color},
        )
        return answer

    def delete(
        self,
        *,
        list_id: str,
    ) -> Dict[str, Any]:
        """Delete a task list and its tasks."""
        answer: Dict[str, Any] = self._client.request(
            "DELETE",
            "/task-lists/{listId}",
            path_params={"listId": list_id},
        )
        return answer


class Tasks(Group):
    """`mailora.tasks`"""

    def list(
        self,
        *,
        list_id: Union[str, Unset] = UNSET,
        status: Union[Literal["open", "completed", "all"], Unset] = UNSET,
        due_before: Union[str, Unset] = UNSET,
        page: Union[int, Unset] = UNSET,
        limit: Union[int, Unset] = UNSET,
    ) -> Dict[str, Any]:
        """List tasks.

        Open tasks by default, oldest first. Paginate with `page` while `hasMore` is true.

        Args:
            list_id: Only this list (see list_task_lists).
            due_before: Only tasks due on or before this day (YYYY-MM-DD).
        """
        answer: Dict[str, Any] = self._client.request(
            "GET",
            "/tasks",
            query={"listId": list_id, "status": status, "dueBefore": due_before, "page": page, "limit": limit},
        )
        return answer

    def create(
        self,
        *,
        title: str,
        list_id: Union[str, Unset] = UNSET,
        notes: Union[Optional[str], Unset] = UNSET,
        due: Union[Optional[str], Unset] = UNSET,
        priority: Union[Literal[0, 1, 5, 9], Unset] = UNSET,
        recurrence: Union[Optional[Dict[str, Any]], Unset] = UNSET,
        remind_at: Union[Optional[str], Unset] = UNSET,
        idempotency_key: Union[str, Unset] = UNSET,
    ) -> Dict[str, Any]:
        """Create a task.

        Without `listId`, the task goes to the first list. `recurrence` requires `due`.

        Args:
            idempotency_key: Same key, same answer for 24 hours: a repeated call never acts twice.
        """
        answer: Dict[str, Any] = self._client.request(
            "POST",
            "/tasks",
            body={"listId": list_id, "notes": notes, "due": due, "priority": priority, "recurrence": recurrence, "remindAt": remind_at, "title": title},
            idempotency_key=idempotency_key,
        )
        return answer

    def update(
        self,
        *,
        task_id: str,
        list_id: Union[str, Unset] = UNSET,
        notes: Union[Optional[str], Unset] = UNSET,
        due: Union[Optional[str], Unset] = UNSET,
        priority: Union[Literal[0, 1, 5, 9], Unset] = UNSET,
        recurrence: Union[Optional[Dict[str, Any]], Unset] = UNSET,
        remind_at: Union[Optional[str], Unset] = UNSET,
        title: Union[str, Unset] = UNSET,
    ) -> Dict[str, Any]:
        """Update a task.

        Partial update; null clears `notes`, `due`, `recurrence` or `remindAt`. `listId` moves the
        task.
        """
        answer: Dict[str, Any] = self._client.request(
            "PATCH",
            "/tasks/{taskId}",
            path_params={"taskId": task_id},
            body={"listId": list_id, "notes": notes, "due": due, "priority": priority, "recurrence": recurrence, "remindAt": remind_at, "title": title},
        )
        return answer

    def delete(
        self,
        *,
        task_id: str,
    ) -> Dict[str, Any]:
        """Delete a task."""
        answer: Dict[str, Any] = self._client.request(
            "DELETE",
            "/tasks/{taskId}",
            path_params={"taskId": task_id},
        )
        return answer

    def complete(
        self,
        *,
        task_id: str,
        completed: Union[bool, Unset] = UNSET,
        due: Union[Optional[str], Unset] = UNSET,
    ) -> Dict[str, Any]:
        """Complete or reopen a task.

        A repeating task is not closed: it moves to its next due date. Pass the `due` you read so
        that a retry never skips an occurrence.

        Args:
            completed: false reopens the task.
        """
        answer: Dict[str, Any] = self._client.request(
            "POST",
            "/tasks/{taskId}/complete",
            path_params={"taskId": task_id},
            body={"completed": completed, "due": due},
        )
        return answer


class BookingPages(Group):
    """`mailora.booking_pages`"""

    def list(
        self,
    ) -> Dict[str, Any]:
        """List booking pages.

        `limit` is the number of pages included in the plan; at 0, existing pages are kept but
        closed to visitors.
        """
        answer: Dict[str, Any] = self._client.request(
            "GET",
            "/booking/pages",
        )
        return answer

    def create(
        self,
        *,
        title: str,
        duration_minutes: int,
        time_zone: str,
        availability: List[Dict[str, Any]],
        calendar_id: str,
        description: Union[Optional[str], Unset] = UNSET,
        enabled: Union[bool, Unset] = UNSET,
        step_minutes: Union[int, Unset] = UNSET,
        buffer_minutes: Union[int, Unset] = UNSET,
        min_notice_minutes: Union[int, Unset] = UNSET,
        max_days_ahead: Union[int, Unset] = UNSET,
        daily_max: Union[Optional[int], Unset] = UNSET,
        all_day_busy: Union[bool, Unset] = UNSET,
        location: Union[Optional[str], Unset] = UNSET,
        video_url: Union[Optional[str], Unset] = UNSET,
        questions: Union[List[Dict[str, Any]], Unset] = UNSET,
        idempotency_key: Union[str, Unset] = UNSET,
    ) -> Dict[str, Any]:
        """Create a booking page.

        The page is public as soon as it is created, unless `enabled` is false. Fails with 403 when
        the plan includes none.

        Args:
            time_zone: IANA time zone, e.g. Europe/Paris.
            availability: Weekly opening hours: day 1 (Monday) to 7 (Sunday), start and end as
                HH:MM.
            calendar_id: Own calendar id (see list_calendars).
            idempotency_key: Same key, same answer for 24 hours: a repeated call never acts twice.
        """
        answer: Dict[str, Any] = self._client.request(
            "POST",
            "/booking/pages",
            body={"title": title, "durationMinutes": duration_minutes, "timeZone": time_zone, "availability": availability, "calendarId": calendar_id, "description": description, "enabled": enabled, "stepMinutes": step_minutes, "bufferMinutes": buffer_minutes, "minNoticeMinutes": min_notice_minutes, "maxDaysAhead": max_days_ahead, "dailyMax": daily_max, "allDayBusy": all_day_busy, "location": location, "videoUrl": video_url, "questions": questions},
            idempotency_key=idempotency_key,
        )
        return answer

    def update(
        self,
        *,
        page_id: str,
        title: Union[str, Unset] = UNSET,
        description: Union[Optional[str], Unset] = UNSET,
        enabled: Union[bool, Unset] = UNSET,
        duration_minutes: Union[int, Unset] = UNSET,
        step_minutes: Union[int, Unset] = UNSET,
        buffer_minutes: Union[int, Unset] = UNSET,
        min_notice_minutes: Union[int, Unset] = UNSET,
        max_days_ahead: Union[int, Unset] = UNSET,
        daily_max: Union[Optional[int], Unset] = UNSET,
        time_zone: Union[str, Unset] = UNSET,
        availability: Union[List[Dict[str, Any]], Unset] = UNSET,
        all_day_busy: Union[bool, Unset] = UNSET,
        location: Union[Optional[str], Unset] = UNSET,
        video_url: Union[Optional[str], Unset] = UNSET,
        questions: Union[List[Dict[str, Any]], Unset] = UNSET,
        calendar_id: Union[str, Unset] = UNSET,
    ) -> Dict[str, Any]:
        """Update a booking page.

        Partial update. `enabled: false` closes the page without losing it.

        Args:
            calendar_id: Own calendar id (see list_calendars).
        """
        answer: Dict[str, Any] = self._client.request(
            "PATCH",
            "/booking/pages/{pageId}",
            path_params={"pageId": page_id},
            body={"title": title, "description": description, "enabled": enabled, "durationMinutes": duration_minutes, "stepMinutes": step_minutes, "bufferMinutes": buffer_minutes, "minNoticeMinutes": min_notice_minutes, "maxDaysAhead": max_days_ahead, "dailyMax": daily_max, "timeZone": time_zone, "availability": availability, "allDayBusy": all_day_busy, "location": location, "videoUrl": video_url, "questions": questions, "calendarId": calendar_id},
        )
        return answer

    def delete(
        self,
        *,
        page_id: str,
    ) -> Dict[str, Any]:
        """Delete a booking page.

        Appointments already booked stay in the calendar and visitors can still cancel them.
        """
        answer: Dict[str, Any] = self._client.request(
            "DELETE",
            "/booking/pages/{pageId}",
            path_params={"pageId": page_id},
        )
        return answer

    def renew_link(
        self,
        *,
        page_id: str,
    ) -> Dict[str, Any]:
        """Replace the public link of a booking page.

        The previous link stops working at once.
        """
        answer: Dict[str, Any] = self._client.request(
            "POST",
            "/booking/pages/{pageId}/link",
            path_params={"pageId": page_id},
        )
        return answer


class Bookings(Group):
    """`mailora.bookings`"""

    def list(
        self,
    ) -> Dict[str, Any]:
        """List upcoming appointments.

        Confirmed appointments booked by visitors, soonest first.
        """
        answer: Dict[str, Any] = self._client.request(
            "GET",
            "/booking/appointments",
        )
        return answer


class Aliases(Group):
    """`mailora.aliases`"""

    def list(
        self,
        *,
        account_id: str,
    ) -> Dict[str, Any]:
        """List aliases.

        Args:
            account_id: Primary @mailora.me mailbox id (see list_mailboxes).
        """
        answer: Dict[str, Any] = self._client.request(
            "GET",
            "/accounts/{accountId}/aliases",
            path_params={"accountId": account_id},
        )
        return answer

    def create(
        self,
        *,
        account_id: str,
        local_part: str,
        name: Union[str, Unset] = UNSET,
        note: Union[str, Unset] = UNSET,
        private: Union[bool, Unset] = UNSET,
        expires_in_days: Union[int, Unset] = UNSET,
    ) -> Dict[str, Any]:
        """Create an alias.

        Creates `localPart@mailora.me`, delivered to the mailbox and usable as a sender. The number
        of aliases depends on the plan.

        Args:
            account_id: Primary @mailora.me mailbox id (see list_mailboxes).
            local_part: Part before the @.
            name: Sender name used with this alias.
            note: Private reminder, never sent.
            private: Do not add the mailbox name and signature when sending.
        """
        answer: Dict[str, Any] = self._client.request(
            "POST",
            "/accounts/{accountId}/aliases",
            path_params={"accountId": account_id},
            body={"localPart": local_part, "name": name, "note": note, "private": private, "expiresInDays": expires_in_days},
        )
        return answer

    def update(
        self,
        *,
        account_id: str,
        alias_id: int,
        enabled: bool,
    ) -> Dict[str, Any]:
        """Enable or disable an alias.

        A disabled alias stops receiving mail until it is enabled again.

        Args:
            account_id: Primary @mailora.me mailbox id (see list_mailboxes).
            alias_id: Alias id (see list_aliases).
        """
        answer: Dict[str, Any] = self._client.request(
            "PATCH",
            "/accounts/{accountId}/aliases/{aliasId}",
            path_params={"accountId": account_id, "aliasId": alias_id},
            body={"enabled": enabled},
        )
        return answer

    def delete(
        self,
        *,
        account_id: str,
        alias_id: int,
    ) -> Dict[str, Any]:
        """Delete an alias.

        The address stops receiving mail and becomes available to other users. Prefer disabling it.

        Args:
            account_id: Primary @mailora.me mailbox id (see list_mailboxes).
            alias_id: Alias id (see list_aliases).
        """
        answer: Dict[str, Any] = self._client.request(
            "DELETE",
            "/accounts/{accountId}/aliases/{aliasId}",
            path_params={"accountId": account_id, "aliasId": alias_id},
        )
        return answer


class AutoReply(Group):
    """`mailora.auto_reply`"""

    def get(
        self,
        *,
        account_id: str,
    ) -> Dict[str, Any]:
        """Get the automatic reply.

        Args:
            account_id: Mailbox id (see list_mailboxes).
        """
        answer: Dict[str, Any] = self._client.request(
            "GET",
            "/accounts/{accountId}/auto-reply",
            path_params={"accountId": account_id},
        )
        return answer

    def set(
        self,
        *,
        account_id: str,
        enabled: bool,
        subject: Union[str, Unset] = UNSET,
        content: Union[str, Unset] = UNSET,
        from_: Union[Optional[str], Unset] = UNSET,
        until: Union[Optional[str], Unset] = UNSET,
    ) -> Dict[str, Any]:
        """Set the automatic reply.

        Turns the out-of-office reply on or off. Omitted `subject`, `content`, `from` and `until`
        keep their stored value. In draft-first mode the text is saved but left off (`enabled:
        false`): the user turns it on in Mailora.

        Args:
            account_id: Mailbox id (see list_mailboxes).
        """
        answer: Dict[str, Any] = self._client.request(
            "PUT",
            "/accounts/{accountId}/auto-reply",
            path_params={"accountId": account_id},
            body={"enabled": enabled, "subject": subject, "content": content, "from": from_, "until": until},
        )
        return answer


class Webhooks(Group):
    """`mailora.webhooks`"""

    def list(
        self,
    ) -> Dict[str, Any]:
        """List webhooks.

        Only the webhooks created by this key or application.
        """
        answer: Dict[str, Any] = self._client.request(
            "GET",
            "/webhooks",
        )
        return answer

    def create(
        self,
        *,
        name: str,
        url: str,
        events: List[Literal["message.received", "message.sent", "contact.created", "contact.updated", "contact.deleted", "event.created", "event.updated", "event.deleted", "task.created", "task.updated", "task.completed", "task.deleted", "booking.created", "booking.rescheduled", "booking.cancelled"]],
        account_ids: Union[List[str], Unset] = UNSET,
        include_object: Union[bool, Unset] = UNSET,
    ) -> Dict[str, Any]:
        """Create a webhook.

        Events are sent as POST requests signed with the Standard Webhooks scheme (`webhook-id`,
        `webhook-timestamp`, `webhook-signature`). Answer 2xx quickly; anything else is retried with
        growing delays. The webhook stops when the key or application that created it is revoked.

        Args:
            url: Public https address, port 443. Redirects are not followed.
            events: Each event requires the read scope of its resource.
            account_ids: Only these mailboxes, for `message.*` events.
            include_object: Adds the full resource as `data.object`. Default false: only identifiers
                leave Mailora.
        """
        answer: Dict[str, Any] = self._client.request(
            "POST",
            "/webhooks",
            body={"name": name, "url": url, "events": events, "accountIds": account_ids, "includeObject": include_object},
        )
        return answer

    def update(
        self,
        *,
        webhook_id: str,
        name: Union[str, Unset] = UNSET,
        url: Union[str, Unset] = UNSET,
        events: Union[List[Literal["message.received", "message.sent", "contact.created", "contact.updated", "contact.deleted", "event.created", "event.updated", "event.deleted", "task.created", "task.updated", "task.completed", "task.deleted", "booking.created", "booking.rescheduled", "booking.cancelled"]], Unset] = UNSET,
        account_ids: Union[List[str], Unset] = UNSET,
        include_object: Union[bool, Unset] = UNSET,
        enabled: Union[bool, Unset] = UNSET,
    ) -> Dict[str, Any]:
        """Update a webhook.

        Partial update. `enabled: true` reactivates a webhook stopped after repeated failures.

        Args:
            url: Public https address, port 443. Redirects are not followed.
            events: Each event requires the read scope of its resource.
            account_ids: Only these mailboxes, for `message.*` events.
            include_object: Adds the full resource as `data.object`. Default false: only identifiers
                leave Mailora.
        """
        answer: Dict[str, Any] = self._client.request(
            "PATCH",
            "/webhooks/{webhookId}",
            path_params={"webhookId": webhook_id},
            body={"name": name, "url": url, "events": events, "accountIds": account_ids, "includeObject": include_object, "enabled": enabled},
        )
        return answer

    def delete(
        self,
        *,
        webhook_id: str,
    ) -> Dict[str, Any]:
        """Delete a webhook."""
        answer: Dict[str, Any] = self._client.request(
            "DELETE",
            "/webhooks/{webhookId}",
            path_params={"webhookId": webhook_id},
        )
        return answer

    def rotate_secret(
        self,
        *,
        webhook_id: str,
    ) -> Dict[str, Any]:
        """Renew the signing secret.

        For a limited time, requests carry two signatures, one per secret, so that no event is
        refused meanwhile.
        """
        answer: Dict[str, Any] = self._client.request(
            "POST",
            "/webhooks/{webhookId}/secret",
            path_params={"webhookId": webhook_id},
        )
        return answer

    def test(
        self,
        *,
        webhook_id: str,
    ) -> Dict[str, Any]:
        """Send a test event.

        Sends one `webhook.test` event now, without retry, and returns the result.
        """
        answer: Dict[str, Any] = self._client.request(
            "POST",
            "/webhooks/{webhookId}/test",
            path_params={"webhookId": webhook_id},
        )
        return answer

    def deliveries(
        self,
        *,
        webhook_id: str,
        cursor: Union[str, Unset] = UNSET,
        limit: Union[int, Unset] = UNSET,
    ) -> Dict[str, Any]:
        """List recent deliveries.

        Newest first. Pass `nextCursor` as `cursor` to read further.
        """
        answer: Dict[str, Any] = self._client.request(
            "GET",
            "/webhooks/{webhookId}/deliveries",
            path_params={"webhookId": webhook_id},
            query={"cursor": cursor, "limit": limit},
        )
        return answer

    def retry_delivery(
        self,
        *,
        webhook_id: str,
        delivery_id: str,
    ) -> Dict[str, Any]:
        """Send a failed delivery again."""
        answer: Dict[str, Any] = self._client.request(
            "POST",
            "/webhooks/{webhookId}/deliveries/{deliveryId}/retry",
            path_params={"webhookId": webhook_id, "deliveryId": delivery_id},
        )
        return answer


class Listeners(Group):
    """`mailora.listeners`"""

    def create(
        self,
        *,
        events: Union[List[Literal["message.received", "message.sent", "contact.created", "contact.updated", "contact.deleted", "event.created", "event.updated", "event.deleted", "task.created", "task.updated", "task.completed", "task.deleted", "booking.created", "booking.rescheduled", "booking.cancelled"]], Unset] = UNSET,
        account_ids: Union[List[str], Unset] = UNSET,
        include_object: Union[bool, Unset] = UNSET,
    ) -> Dict[str, Any]:
        """Listen to events live.

        Same events as webhooks, read by your program instead of being sent to an address: nothing
        to expose on the internet. Then call `listeners.next` in a loop. A listener nobody reads
        ends after a few minutes. Each event requires the read scope of its resource. Without
        `events`: every event these credentials can read.

        Args:
            account_ids: Only these mailboxes, for `message.*` events.
            include_object: Adds the full resource as `data.object`.
        """
        answer: Dict[str, Any] = self._client.request(
            "POST",
            "/listeners",
            body={"events": events, "accountIds": account_ids, "includeObject": include_object},
        )
        return answer

    def next(
        self,
        *,
        listener_id: str,
        cursor: Union[str, Unset] = UNSET,
        wait_seconds: Union[int, Unset] = UNSET,
    ) -> Dict[str, Any]:
        """Wait for the next events.

        Answers as soon as an event arrives, or with an empty list after `waitSeconds`. Pass the
        returned `cursor` to the next call: it confirms what you received. Without it, the same
        events come back.
        """
        answer: Dict[str, Any] = self._client.request(
            "GET",
            "/listeners/{listenerId}/events",
            path_params={"listenerId": listener_id},
            query={"cursor": cursor, "waitSeconds": wait_seconds},
        )
        return answer

    def delete(
        self,
        *,
        listener_id: str,
    ) -> Dict[str, Any]:
        """Stop listening."""
        answer: Dict[str, Any] = self._client.request(
            "DELETE",
            "/listeners/{listenerId}",
            path_params={"listenerId": listener_id},
        )
        return answer


class Operations(Transport):
    """Every operation, grouped as in the API reference."""

    def _attach(self) -> None:
        self.credentials = Credentials(self)
        self.accounts = Accounts(self)
        self.folders = Folders(self)
        self.messages = Messages(self)
        self.attachments = Attachments(self)
        self.tags = Tags(self)
        self.drafts = Drafts(self)
        self.scheduled = Scheduled(self)
        self.contacts = Contacts(self)
        self.calendars = Calendars(self)
        self.events = Events(self)
        self.task_lists = TaskLists(self)
        self.tasks = Tasks(self)
        self.booking_pages = BookingPages(self)
        self.bookings = Bookings(self)
        self.aliases = Aliases(self)
        self.auto_reply = AutoReply(self)
        self.webhooks = Webhooks(self)
        self.listeners = Listeners(self)
