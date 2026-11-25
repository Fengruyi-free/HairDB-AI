class APIError(Exception):
    def __init__(self, status, code, message, detail=None):
        self.status = status
        self.payload = {"error_code": code, "message": message, "detail": detail}
