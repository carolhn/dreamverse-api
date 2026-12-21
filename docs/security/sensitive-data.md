# Sensitive Data Protection

DreamVerse protects sensitive information through sanitized configuration errors,
controlled API responses and restricted logging.

## Environment Validation

- Environment variables are validated using Yup.
- Validation errors expose field names only.
- Original validation errors and sensitive values are not preserved.

## Error Handling

- Known application errors return predefined messages and error codes.
- Unexpected errors return HTTP 500 with a generic message.
- External provider errors are not exposed directly.

## Logging

The application does not intentionally log:

- API keys and database credentials.
- Authentication tokens and passwords.
- Personal user information.
- Dream content, conversations, audio and images.
- Raw external provider error responses.

Database query logging is disabled.

## Development Scripts

POC scripts must use fictional data and avoid logging credentials or raw error
responses.

## Testing

Automated tests validate sensitive data protection across environment
configuration, error handling, authentication, AI providers and Storage.
